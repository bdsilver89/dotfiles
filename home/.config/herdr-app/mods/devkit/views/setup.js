// Setup dialog: connect GitHub, Linear, Jira and Slack, and pick the agent and
// editor. Tokens go to the system keyring; everything else to this machine's
// ~/.config/herdr-app/devkit.json. Opened with devkit.setup or a Set up button.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, Input, InputState, TextView } from "gpui-base";
import { theme, props, closeOverlay, notify, openOverlay } from "../lib/host.js";
import { config, secret, sh, writeLocalConfig, openTerminal, openUrl, icon, LOCAL_CONFIG, invalidate, tokenProblem, ghLogins } from "../lib/ctx.js";
import { storeKeyring, deleteKeyring } from "../lib/secrets.js";
import { testLinear, testJira, testSlack, jiraOrigin } from "../lib/trackers.js";
import { button, scrollArea } from "../lib/ui.js";

export function openSetup() {
  openOverlay({ mod: "devkit", kind: "dialog", width: 620, height: 0.86, props: { view: "setup" } });
}

const TOKENS = {
  linear: { key: "linear-token", help: "https://linear.app/settings/account/security" },
  jira: { key: "jira-token", help: "https://id.atlassian.com/manage-profile/security/api-tokens" },
  slack: { key: "slack-token", help: "https://api.slack.com/apps" },
};

function describe(spec) {
  if (!spec) return "not configured";
  if (typeof spec === "string") return "set in config file";
  if (spec.keyring) return "saved in keyring";
  if (spec.env) return `from $${spec.env}`;
  return "from a command";
}

export default class Setup {
  init(_p, cx) {
    const field = (placeholder, masked = false) => {
      const s = InputState.new({ placeholder });
      if (masked) s.set_masked(true);
      return s;
    };
    this.f = {
      linearToken: field("lin_api_…  (leave empty to keep)", true),
      jiraSite: field("https://yourcompany.atlassian.net"),
      jiraEmail: field("you@company.com"),
      jiraToken: field("Atlassian API token  (leave empty to keep)", true),
      slackToken: field("xoxp-…  (leave empty to keep)", true),
      slackChannels: field("eng, deploys, incidents"),
      agent: field("empty: most-used installed agent, e.g. claude --model opus"),
      editor: field("nvim"),
    };
    this.status = {}; this.tests = {}; this.loading = true;
    this.load(cx);
  }

  load(cx) {
    cx.spawn(async (cx) => {
      const cfg = await config();
      const j = cfg.jira ?? {}, s = cfg.slack ?? {};
      this.f.jiraSite.set_value(j.site ?? "");
      this.f.jiraEmail.set_value(typeof j.email === "string" ? j.email : (await secret(j.email)) ?? "");
      this.f.slackChannels.set_value((s.channels ?? []).join(", "));
      this.f.agent.set_value(Array.isArray(cfg.agent) ? cfg.agent.join(" ") : "");
      this.f.editor.set_value((cfg.editor ?? ["nvim"]).join(" "));
      this.specs = { linear: cfg.linear?.token, jira: j.token, slack: s.token };
      for (const k of Object.keys(TOKENS)) {
        const v = await secret(this.specs[k]).catch(() => null);
        const spec = this.specs[k];
        this.status[k] = v ? { set: true, where: describe(spec) } : { set: false, where: `not set${spec?.env ? ` ($${spec.env} is empty)` : ""}` };
      }
      // Asks GitHub who this is, on this computer and each connected machine
      // (`gh api user` works on every gh version; `auth status --active` doesn't).
      invalidate("gh:");
      const logins = await ghLogins().catch(() => []);
      const where = (x) => (x.on ? x.on : "this computer");
      const ok = logins.filter((x) => x.login);
      this.status.github = { set: ok.length > 0, where: ok.length ? ok.map((x) => `${x.login} on ${where(x)}`).join(", ") : "not logged in anywhere" };
      this.status.githubLines = logins.map((x) => `${where(x)}: ${x.login ? `logged in as ${x.login}` : x.err ?? "not logged in"}`);
      this.status.githubLocal = logins.find((x) => x.on === null)?.login ?? null;
      this.loading = false;
      cx.notify();
    });
  }

  // The token to test: what's typed, else what's already configured.
  async token(k, input) { return input.value().trim() || (await secret(this.specs?.[k]).catch(() => null)); }

  test(k, cx) {
    invalidate("secret:");
    this.tests[k] = { busy: true }; cx.notify();
    cx.spawn(async (cx) => {
      try {
        let who;
        if (k === "linear") {
          const t = await this.token(k, this.f.linearToken); if (!t) throw new Error("No API key");
          const bad = tokenProblem(t, "API key"); if (bad) throw new Error(bad);
          who = await testLinear(t);
        } else if (k === "jira") {
          const t = await this.token(k, this.f.jiraToken), site = this.f.jiraSite.value().trim(), email = this.f.jiraEmail.value().trim();
          if (!site || !email || !t) throw new Error("Site, email and API token are all needed");
          const bad = tokenProblem(t, "API token") ?? tokenProblem(email, "email"); if (bad) throw new Error(bad);
          if (!/^https:\/\//.test(site)) throw new Error("The site should start with https://, e.g. https://yourcompany.atlassian.net");
          who = await testJira(site, email, t);
        } else {
          const t = await this.token(k, this.f.slackToken); if (!t) throw new Error("No token");
          const bad = tokenProblem(t); if (bad) throw new Error(bad);
          who = await testSlack(t);
        }
        this.tests[k] = { ok: true, text: `Connected as ${who}` };
      } catch (e) { this.tests[k] = { ok: false, text: String(e?.message ?? e).slice(0, 200) }; }
      cx.notify();
    });
  }

  forget(k, cx) {
    cx.spawn(async (cx) => {
      await deleteKeyring(TOKENS[k].key);
      await writeLocalConfig({ [k]: { token: null } });
      this.tests[k] = null; this.load(cx);
    });
  }

  save(cx) {
    if (this.saving) return;
    this.saving = true; cx.notify();
    cx.spawn(async (cx) => {
      try {
        const patch = { linear: {}, jira: {}, slack: {} };
        for (const [k, input] of [["linear", this.f.linearToken], ["jira", this.f.jiraToken], ["slack", this.f.slackToken]]) {
          const v = input.value().trim();
          if (!v) continue;
          const bad = tokenProblem(v, `${k} token`); if (bad) throw new Error(bad);
          try { await storeKeyring(TOKENS[k].key, v); }
          catch (e) { throw new Error(`Saving the ${k} token to the keyring failed: ${e?.message ?? e}`); }
          patch[k].token = { keyring: TOKENS[k].key };
          input.set_value("");
        }
        const words = (s) => s.trim().split(/\s+/).filter(Boolean);
        patch.jira.site = jiraOrigin(this.f.jiraSite.value()) || null;
        this.f.jiraSite.set_value(patch.jira.site ?? "");
        patch.jira.email = this.f.jiraEmail.value().trim() || null;
        patch.slack.channels = this.f.slackChannels.value().split(/[,\s]+/).map((c) => c.replace(/^#/, "")).filter(Boolean);
        patch.agent = words(this.f.agent.value()).length ? words(this.f.agent.value()) : null;
        const editor = words(this.f.editor.value());
        patch.editor = editor.length && editor.join(" ") !== "nvim" ? editor : null;
        try { await writeLocalConfig(patch); }
        catch (e) { throw new Error(`Writing ${LOCAL_CONFIG()} failed: ${e?.message ?? e}`); }
        this.saveError = null;
        notify({ title: "Developer setup saved", body: "Tokens are in your keyring; settings in devkit.json.", level: "success", timeout: 3000 });
        closeOverlay(props().overlay);
      } catch (e) {
        this.saveError = String(e?.message ?? e).slice(0, 600);
        notify({ title: "Couldn't save setup", body: this.saveError.slice(0, 300), level: "error" });
      } finally { this.saving = false; cx.notify(); }
    });
  }

  section(k, title, about, rows) {
    const t = theme(), st = this.status[k], test = this.tests[k];
    return v_flex().gap(8).px(18).py(14).border_b(1).border_color(t.border)
      .child(h_flex().gap(8).items_center()
        .child(div().font_semibold().text_size(13.5).child(title))
        .child(div().size(7).rounded(4).bg(this.loading ? t.dim : st?.set ? t.done : t.dim))
        .child(div().text_size(11.5).text_color(t.dim).child(this.loading ? "checking…" : st?.where ?? ""))
        .child(div().flex_1())
        .when(k in TOKENS, (e) => e
          .when(this.specs?.[k]?.keyring !== undefined, (e) => e.child(button(`forget-${k}`, "Forget token", (_e, cx) => this.forget(k, cx))))
          .child(button(`help-${k}`, "Get a token", () => openUrl(TOKENS[k].help), { glyph: "external" }))
          .child(button(`test-${k}`, test?.busy ? "Testing…" : "Test", (_e, cx) => this.test(k, cx), { disabled: Boolean(test?.busy) }))))
      .child(div().text_size(11.5).text_color(t.muted).child(about))
      .children(rows)
      .when(Boolean(test?.text), (e) => e.child(h_flex().gap(6).items_center().text_size(11.5).text_color(test.ok ? t.done : t.blocked)
        .child(svg(icon(test.ok ? "check" : "x")).size(12)).child(test.text)));
  }

  row(label, state) {
    const t = theme();
    return h_flex().gap(10).items_center()
      .child(div().w(96).flex_none().text_size(12).text_color(t.muted).child(label))
      .child(div().flex_1().min_w(0).h(30).px(9).flex().items_center().rounded(7).border_1().border_color(t.border).bg(t.background).cursor_text()
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .child(Input.new(state).h_full().w_full().text_size(12.5).text_color(t.foreground)));
  }

  render(_cx) {
    const t = theme(), gh = this.status.github;
    return v_flex().size_full().min_h(0).bg(t.popover).text_color(t.foreground)
      .child(h_flex().h(48).flex_none().px(18).items_center().border_b(1).border_color(t.border)
        .child(div().font_semibold().text_size(15).child("Developer setup"))
        .child(div().flex_1())
        .child(div().id("setup-close").size(26).flex().items_center().justify_center().rounded(6).cursor_pointer().text_color(t.dim)
          .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click(() => closeOverlay(props().overlay)).child(svg(icon("close")).size(14))))
      .child(scrollArea("setup-body", [
        v_flex().gap(8).px(18).py(14).border_b(1).border_color(t.border)
          .child(h_flex().gap(8).items_center()
            .child(div().font_semibold().text_size(13.5).child("GitHub"))
            .child(div().size(7).rounded(4).bg(gh?.set ? t.done : t.dim))
            .child(div().text_size(11.5).text_color(t.dim).child(this.loading ? "checking…" : gh?.where ?? ""))
            .child(div().flex_1())
            .child(button("gh-login", this.status.githubLocal ? "Switch account here" : "Log in here", () => { closeOverlay(props().overlay); openTerminal(["gh", "auth", "login"]); }, { glyph: "terminal" })))
          .child(div().text_size(11.5).text_color(t.muted).child("Panels for a repo run gh on that repo's machine. The inbox and PRs opened by name use this computer when gh is logged in here, else the first machine where it is."))
          .children((this.status.githubLines ?? []).map((l) => div().text_size(11.5).text_color(t.dim).child(`• ${l}`))),
        this.section("linear", "Linear", "A personal API key (Settings → Account → Security & access).", [this.row("API key", this.f.linearToken)]),
        this.section("jira", "Jira Cloud", "Your site, account email and an Atlassian API token. Shows issues assigned to you.",
          [this.row("Site", this.f.jiraSite), this.row("Email", this.f.jiraEmail), this.row("API token", this.f.jiraToken)]),
        this.section("slack", "Slack", "A user token (xoxp-) from a Slack app with search:read, channels:history, groups:history, channels:read, groups:read, users:read, and chat:write to reply and post.",
          [this.row("User token", this.f.slackToken), this.row("Channels", this.f.slackChannels)]),
        v_flex().gap(8).px(18).py(14)
          .child(div().font_semibold().text_size(13.5).child("Agents and editor"))
          .child(this.row("Agent", this.f.agent))
          .child(this.row("Editor", this.f.editor)),
      ]))
      .when(Boolean(this.saveError), (e) => e.child(div().flex_none().mx(18).mt(8).p(10).rounded(7).bg(t.blocked + "18").border_1().border_color(t.blocked + "55")
        .text_size(11.5).child(TextView.markdown("setup-error", "```\n" + this.saveError + "\n```").selectable(true))))
      .child(h_flex().h(52).flex_none().px(18).gap(8).items_center().border_t(1).border_color(t.border)
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(`Settings: ${LOCAL_CONFIG().replace(/^.*\/\.config/, "~/.config")} · tokens: keyring`))
        .child(button("setup-cancel", "Cancel", () => closeOverlay(props().overlay)))
        .child(button("setup-save", this.saving ? "Saving…" : "Save", (_e, cx) => this.save(cx), { primary: true, disabled: this.saving || this.loading })));
  }
}

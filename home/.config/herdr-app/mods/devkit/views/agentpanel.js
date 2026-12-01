// The Work drawer for an agent: what it is and where, the tail of its terminal,
// a message box with quick prompts, and the way to land its work (review,
// open a PR, merge, clean up). Built from a Work agent item.
import { div, svg, image } from "gpui-kit";
import { v_flex, h_flex, Input } from "gpui-base";
import { theme, settings, window, hc, run, notify, home } from "../lib/host.js";
import { repoInfo, config, openUrl, icon } from "../lib/ctx.js";
import { currentPr } from "../lib/github.js";
import { branchStat, pushAndOpenPr, openPrTask, readyPr } from "../lib/ship.js";
import { confirmThen } from "../lib/confirm.js";
import { showPanel } from "../lib/panels.js";
import { button, pill, newInput, checkColor, rollup, str, scrollArea } from "../lib/ui.js";

const PROMPTS = [
  "Run the tests and fix any failures.",
  "Rebase on the base branch and resolve any conflicts.",
  "Summarize what you changed and what's left.",
  "Commit your work with a clear message.",
];

export default class AgentPanel {
  constructor(item) { this.item = item; }

  init(cx) {
    this.tail = ""; this.repo = null; this.stat = null; this.pr = undefined; this.prompts = PROMPTS;
    this.input = newInput("Message this agent…  (Enter to send)", this, "typing");
    this.input.on("submit", (_e, cx) => this.send(this.input.value().trim(), cx));
    this.read(cx); this.loadRepo(cx);
    this.timer = cx.timer.every(3000, (cx) => { if (window()?.visible !== false) this.read(cx); });
    cx.spawn(async (cx) => { const p = (await config()).prompts; if (Array.isArray(p) && p.length) this.prompts = p; cx.notify(); });
  }

  close() { this.timer?.cancel(); }

  // The last lines of its screen, plain text.
  read(cx) {
    cx.spawn(async (cx) => {
      const r = await hc(["read", this.item.address, "--lines", "40"]).catch(() => null);
      const text = r?.code === 0 ? String(r.stdout ?? "").replace(/\s+$/, "") : "";
      if (text !== this.tail) { this.tail = text; cx.notify(); }
    });
  }

  loadRepo(cx) {
    const { cwd, on } = this.item;
    if (!cwd) return;
    cx.spawn(async (cx) => {
      this.repo = await repoInfo(cwd, on).catch(() => null);
      if (this.repo) {
        const [stat, pr] = await Promise.all([branchStat(this.repo).catch(() => null), this.repo.slug ? currentPr(this.repo, 15000).catch(() => null) : null]);
        this.stat = stat; this.pr = pr;
      }
      cx.notify();
    });
  }

  send(text, cx) {
    if (!text) return;
    cx.spawn(async (cx) => {
      const r = await hc(["send", this.item.address, text]).catch((e) => ({ code: 1, stderr: String(e) }));
      if (r.code === 0) { this.input.set_value(""); this.read(cx); }
      else notify({ title: "Message not sent", body: String(r.stderr || r.stdout).slice(0, 300), level: "error" });
      cx.notify();
    });
  }

  // Focus the agent, then show Changes, which follows the focused pane's worktree.
  review() { run("agent.focus", { terminal: this.item.address }); showPanel("changes", { toggle: false }); }

  openPr(cx) {
    this.busy = "Opening PR…"; cx.notify();
    cx.spawn(async (cx) => {
      try { const url = await pushAndOpenPr(this.repo); notify({ title: "Pull request opened", body: url, level: "success", timeout: 5000 }); this.loadRepo(cx); }
      catch (e) { notify({ title: "Couldn't open the PR", body: String(e?.message ?? e).slice(0, 400), level: "error" }); }
      finally { this.busy = null; cx.notify(); }
    });
  }

  where() { return { cwd: this.repo.root, on: this.repo.on }; }

  merge(auto) {
    const pr = this.pr;
    confirmThen(auto ? `Turn on auto-merge for #${pr.number}?` : `Merge #${pr.number}?`,
      `${pr.title}. ${auto ? "GitHub merges it once required checks and reviews pass." : "Merges now with a method this repository allows."}`,
      { type: "merge-pr", where: this.where(), slug: this.repo.slug, number: pr.number, auto });
  }

  ready(cx) {
    cx.spawn(async (cx) => {
      try { await readyPr(this.where(), this.repo.slug, this.pr.number); notify({ title: `#${this.pr.number} is ready for review`, level: "success", timeout: 3000 }); this.loadRepo(cx); }
      catch (e) { notify({ title: "Couldn't mark it ready", body: String(e?.message ?? e).slice(0, 300), level: "error" }); }
    });
  }

  cleanup() {
    confirmThen("Clean up this worktree?", `Closes the space for ${this.repo.branch} (ending this agent), removes the checkout, and deletes the branch if git sees it as merged. Skipped if there are uncommitted changes.`,
      { type: "remove-worktrees", repo: this.repo, branches: [this.repo.branch] });
  }

  stop() {
    confirmThen(`Stop ${this.item.key}?`, `Ends the agent in ${this.item.spaceName} · ${this.item.tabName}. Its worktree and changes stay.`, { type: "kill-agent", address: this.item.address });
  }

  ship(t) {
    const repo = this.repo, pr = this.pr, stat = this.stat;
    if (!repo) return div().text_size(11.5).text_color(t.dim).child(this.item.cwd ? "Not a git repository." : "No folder.");
    const onBase = repo.branch === repo.defaultBranch, checks = pr ? rollup(pr.statusCheckRollup) : null;
    const merged = pr?.state === "MERGED", open = pr?.state === "OPEN";
    return v_flex().gap(8)
      .child(h_flex().gap(8).items_center().text_size(11.5).text_color(t.muted).flex_wrap()
        .child(svg(icon("branch")).size(12)).child(str(repo.branch ?? "detached"))
        .when(Boolean(stat), (e) => e.child(div().text_color(t.ansi2).child(`+${stat.add}`)).child(div().text_color(t.ansi1).child(`−${stat.del}`))
          .child(div().text_color(t.dim).child(`${stat.files} files · ${stat.ahead} commit${stat.ahead === 1 ? "" : "s"} ahead of ${repo.defaultBranch}`)))
        .when(Boolean(pr), (e) => e.child(pill(`#${pr.number} ${pr.isDraft ? "draft" : pr.state.toLowerCase()}`, merged ? t.ansi5 : open ? t.done : t.blocked))
          .when(checks && checks !== "none", (e) => e.child(pill(`checks ${checks}`, checkColor(checks))))))
      .child(h_flex().gap(5).flex_wrap()
        .child(button("ap-review", "Review changes", () => this.review(), { glyph: "diff" }))
        .when(!pr && !onBase && stat?.ahead > 0, (e) => e
          .child(button("ap-pr-agent", "Agent opens PR", (_e, cx) => this.send(openPrTask(repo), cx), { glyph: "agent", primary: true }))
          .child(button("ap-pr-fill", this.busy ?? "Open PR from commits", (_e, cx) => this.openPr(cx), { glyph: "pr", disabled: Boolean(this.busy) })))
        .when(open, (e) => e
          .child(button("ap-pr-view", "Open PR", () => openUrl(pr.url), { glyph: "external" }))
          .when(pr?.isDraft, (e) => e.child(button("ap-ready", "Ready for review", (_e, cx) => this.ready(cx), { glyph: "check" })))
          .when(!pr?.isDraft, (e) => e
            .child(button("ap-merge", "Merge", () => this.merge(false), { glyph: "pr-merged", primary: checks === "pass" }))
            .child(button("ap-auto", "Auto-merge", () => this.merge(true), { glyph: "pr-merged" }))))
        .when(merged && !onBase, (e) => e.child(button("ap-clean", "Clean up worktree", () => this.cleanup(), { glyph: "close", primary: true }))));
  }

  render(_cx) {
    const t = theme(), a = this.item, mono = settings().font_family ?? "JetBrains Mono";
    const statusColor = { blocked: t.blocked, done: t.done, working: t.working }[a.status] ?? t.idle;
    return v_flex().size_full().min_h(0).bg(t.background).text_color(t.foreground)
      .child(v_flex().flex_none().px(14).pt(12).pb(10).gap(6).border_b(1).border_color(t.border)
        .child(h_flex().gap(8).items_center()
          .when(Boolean(a.program?.icon), (e) => e.child(a.program.tint ? svg(a.program.icon).size(16) : image(a.program.icon).size(16)))
          .child(div().text_size(15).font_semibold().child(str(a.key)))
          .child(pill(a.status === "blocked" ? "needs you" : str(a.status), statusColor))
          .child(div().flex_1())
          .child(button("ap-go", "Go to", () => run("agent.focus", { terminal: a.address }), { glyph: "agent", primary: true }))
          .child(button("ap-peek", "Peek", () => run("terminal.peek", { terminal: a.address }), { glyph: "eye" }))
          .child(button("ap-stop", "Stop", () => this.stop(), { glyph: "close" })))
        .child(div().text_size(12.5).child(str(a.title)))
        .child(h_flex().gap(8).text_size(11).text_color(t.dim).flex_wrap()
          .child(`${str(a.spaceName)} · ${str(a.tabName)}`).when(Boolean(a.on), (e) => e.child(`on ${a.on}`))
          .when(Boolean(a.cwd), (e) => e.child(str(a.cwd).replace(home(), "~")))
          .when(Boolean(a.issue), (e) => e.child(div().id("ap-issue").text_color(t.accent).cursor_pointer().on_click(() => openUrl(a.issue.url)).child(`${a.issue.key} ${str(a.issue.title)}`.trim())))))
      .child(div().flex_none().px(14).py(10).border_b(1).border_color(t.border).child(this.ship(t)))
      .child(div().flex_1().min_h(0).flex().flex_col().bg(t.surface)
        .child(scrollArea("ap-tail", [div().px(12).py(8).font_family(mono).text_size(11.5).text_color(t.muted).whitespace_nowrap()
          .children((this.tail || "(no output yet)").split("\n").slice(-40).map((l) => div().child(l || " ")))])))
      .child(v_flex().flex_none().p(8).gap(6).border_t(1).border_color(t.border).bg(t.chrome)
        .child(h_flex().gap(4).flex_wrap().children(this.prompts.map((p, i) => div().id(`ap-q-${i}`).px(8).h(22).flex().items_center().rounded(11).border_1().border_color(t.border)
          .cursor_pointer().text_size(11).text_color(t.muted).hover((s) => s.border_color(t.accent).text_color(t.foreground))
          .on_click((_e, cx) => this.send(p, cx)).child(str(p)))))
        .child(h_flex().gap(6)
          .child(div().flex_1().min_w(0).h(28).px(8).flex().items_center().rounded(6).border_1().border_color(this.typing ? t.accent : t.border).bg(t.background).cursor_text()
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(Input.new(this.input).h_full().w_full().text_size(12).text_color(t.foreground)))
          .child(button("ap-send", "Send", (_e, cx) => this.send(this.input.value().trim(), cx), { primary: true }))));
  }
}

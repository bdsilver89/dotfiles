// Bottom bar: machine, branch (ahead/behind), this branch's PR and its checks,
// agents needing you. Also receives devkit.* commands.
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme, agents, nextCommand, checking, window, run, shared, setShared, notify } from "../lib/host.js";
import { fetchInbox, attention, markSeen } from "../lib/inbox.js";
import { runAuto } from "../lib/auto.js";
import { location, locationKey, repoInfo, icon, openUrl } from "../lib/ctx.js";
import { currentPr, aheadBehind } from "../lib/github.js";
import { PANELS, showPanel, togglePanel } from "../lib/panels.js";
import { checkColor, rollup, str } from "../lib/ui.js";
import { openSetup } from "./setup.js";
import { runPending } from "../lib/confirm.js";
import { openWork } from "../lib/open.js";
import { openGoto } from "./goto.js";
import { openKeys } from "./keys.js";
import { openActions } from "./actions.js";

// devkit.<command> → what the Work tab opens on. The old panel names still work.
const WORK = { work: {}, "work-inbox": { source: "inbox" }, "work-agents": { source: "agents" }, agents: { source: "agents" }, inbox: { source: "inbox" }, "work-prs": { source: "prs" }, prs: { source: "prs" },
  issues: { source: "github" }, "work-jira": { source: "jira", mode: "board" }, "work-linear": { source: "linear", mode: "board" }, board: { mode: "board" } };

export default class Status {
  init(_p, cx) {
    this.repo = null; this.pr = null; this.ab = null; this.key = null;
    if (checking()) return;
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "toggle") togglePanel();
        else if (c === "setup") openSetup();
        else if (c === "pending") await runPending();
        else if (c in WORK) openWork(WORK[c]);
        else if (c === "goto") openGoto();
        else if (c === "keys") openKeys();
        else if (c === "actions") openActions();
        else if (c === "search") { showPanel("search", { toggle: false }); setShared("devkit.search.focus", Date.now()); }
        else if (c === "docs") run("pane.split", { direction: "right", mod: "devkit", props: { view: "markdown" } });
        else if (c === "reload") { run("layout.switch", { name: "main" }); run("layout.switch", { name: "developer" }); }
        else if (PANELS.some((p) => p.id === c)) showPanel(c, { toggle: false });
        cx.notify();
      }
    });
    cx.timer.every(30000, (cx) => { if (window()?.visible !== false) this.refresh(cx, true); });
    this.pollInbox(cx);
    // Opt-in automatic feedback to agents (off unless turned on in Work › Agents).
    cx.timer.every(90000, (cx) => cx.spawn(async () => { await runAuto().catch(() => {}); }));
    cx.timer.every(120000, (cx) => { if (window()?.visible !== false) this.pollInbox(cx); });
  }

  // Keeps the inbox count fresh for the top bar and toasts what newly needs you.
  pollInbox(cx) {
    cx.spawn(async (cx) => {
      const items = await fetchInbox().catch(() => null);
      if (!items) return;
      if (shared("devkit.inbox.seen") == null) markSeen(items);
      const need = attention(items), ids = new Set(need.filter((i) => i.needs).map((i) => i.id));
      if (this.needIds) {
        const fresh = need.filter((i) => i.needs && !this.needIds.has(i.id));
        if (fresh.length) notify({ title: fresh.length === 1 ? `${fresh[0].repo}: ${fresh[0].why}` : `${fresh.length} items need you`,
          body: fresh.slice(0, 3).map((i) => i.title).join(" · "), level: "info", action: { name: "devkit.inbox" } });
      }
      this.needIds = ids;
      setShared("devkit.inbox.count", need.length);
      cx.notify();
    });
  }

  refresh(cx, poll = false) {
    const key = locationKey();
    if (!poll && key === this.key) return;
    this.key = key;
    const { cwd, on } = location();
    cx.spawn(async (cx) => {
      const repo = await repoInfo(cwd, on).catch(() => null);
      if (this.key !== key) return;
      this.repo = repo;
      const [pr, ab] = await Promise.all([currentPr(repo).catch(() => null), repo?.branch ? aheadBehind(repo).catch(() => null) : null]);
      if (this.key !== key) return;
      this.pr = pr; this.ab = ab;
      cx.notify();
    });
  }

  // The issue this branch was started for (recorded when work started).
  issueLink() {
    const branch = this.repo?.branch;
    if (!branch) return null;
    return Object.values(shared("devkit.links") ?? {}).find((l) => l.branch === branch && l.key && (l.on ?? null) === (this.repo.on ?? null)) ?? null;
  }

  chip(id, glyph, text, color, onClick, tip) {
    const t = theme();
    return h_flex().id(id).h(20).px(6).gap(5).items_center().rounded(5).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
      .when(Boolean(tip), (e) => e.tooltip(tip)).on_click(onClick)
      .child(svg(icon(glyph)).size(12).when(Boolean(color), (e) => e.text_color(color))).child(str(text));
  }

  render(cx) {
    this.refresh(cx);
    const t = theme(), { space } = location(), list = agents(), needs = list.filter((a) => a.status === "blocked").length;
    const repo = this.repo, pr = this.pr, ab = this.ab;
    const checks = pr ? rollup(pr.statusCheckRollup) : null;
    const ciGlyph = checks === "pass" ? "check" : checks === "fail" ? "x" : "dot";
    return h_flex().size_full().px(10).gap(6).items_center().bg(t.chrome).border_t(1).border_color(t.border).text_size(11.5).text_color(t.muted)
      .child(this.chip("st-machine", space?.machine ? "server" : "monitor", space?.machine ?? "local", null, () => {}))
      .when(Boolean(repo?.branch), (e) => e.child(this.chip("st-branch", "branch",
        `${repo.branch}${ab && (ab.ahead || ab.behind) ? `  ↑${ab.ahead} ↓${ab.behind}` : ""}`, null, () => showPanel("changes", { toggle: false }), `${repo.name} · show changes`)))
      .when(Boolean(pr), (e) => e.child(this.chip("st-pr", "pr", `#${pr.number}${pr.isDraft ? " draft" : ""}`, pr.reviewDecision ? checkColor(pr.reviewDecision) : t.accent,
        () => openWork({ source: "prs" }), pr.title)))
      .when(Boolean(this.issueLink()), (e) => { const l = this.issueLink(); return e.child(this.chip("st-issue", "issue", l.key, t.accent, () => openUrl(l.url), l.title)); })
      .when(Boolean(pr) && checks !== "none", (e) => e.child(this.chip("st-ci", ciGlyph, checks, checkColor(checks), () => showPanel("ci", { toggle: false }), "Checks for this PR")))
      .child(h_flex().gap(5).items_center().px(4).child(div().size(6).rounded(3).bg(list.some((a) => a.status === "working") ? t.working : t.dim))
        .child(`${list.length} ${list.length === 1 ? "agent" : "agents"}`)
        .when(needs > 0, (e) => e.child(div().text_color(t.blocked).child(`· ${needs} need${needs === 1 ? "s" : ""} you`))))
      .child(div().flex_1())
      .child(div().id("st-palette").pl(6).text_color(t.dim).cursor_pointer().hover((s) => s.text_color(t.foreground)).on_click(() => run("app.palette")).child("⌘⇧P"));
  }
}

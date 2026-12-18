// The Checks tab of a PR's detail pane: every check grouped by outcome, with
// logs, rerun and a fix-it agent for GitHub Actions jobs. Refreshes on its own
// while anything is still running.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, notify, window } from "../lib/host.js";
import { gh, ghHost, ago, icon, cached, invalidate, openUrl, openTerminal, pagedArgv, repoInfo } from "../lib/ctx.js";
import { button, scrollArea, errorBox, checkColor, str } from "../lib/ui.js";
import { startWork, startHere } from "../lib/work.js";

const GROUPS = [["fail", "Failing"], ["pending", "Running"], ["pass", "Passed"], ["skipping", "Skipped"], ["cancel", "Cancelled"]];
const glyph = (b) => (b === "pass" ? "check" : b === "fail" ? "x" : b === "pending" ? "spinner" : "skip");
const runId = (link) => /\/actions\/runs\/(\d+)/.exec(link ?? "")?.[1] ?? null;
const duration = (a, b) => {
  const s = (Date.parse(b || new Date().toISOString()) - Date.parse(a)) / 1000;
  return !isFinite(s) || s <= 0 ? "" : s < 60 ? `${Math.round(s)}s` : `${Math.floor(s / 60)}m${String(Math.round(s % 60)).padStart(2, "0")}s`;
};

export default class PrChecks {
  constructor(p) { this.p = { ...p }; this.located = Boolean(p.root); this.R = p.slug ? ["-R", p.slug] : []; }

  init(cx) {
    this.checks = null; this.expanded = null;
    this.load(cx);
    this.timer = cx.timer.every(15000, (cx) => {
      if (window()?.visible !== false && (this.checks ?? []).some((c) => c.bucket === "pending")) this.load(cx, true);
    });
  }

  close() { this.timer?.cancel(); }

  load(cx, force = false) {
    if (this.loading) return;
    this.loading = true;
    cx.spawn(async (cx) => {
      try {
        if (!this.located) { const h = await ghHost(); this.p.root = h.cwd; this.p.on = h.on; this.located = true; }
        const { root, on, number } = this.p, key = `checks:${this.p.slug ?? root}:${number}`;
        if (force) invalidate(key);
        this.checks = await cached(key, 10000, async () => {
          // gh exits non-zero while checks fail or run; its JSON is still on stdout.
          const r = await gh(root, ["pr", "checks", String(number), ...this.R, "--json", "name,state,bucket,link,workflow,startedAt,completedAt,description,event"], on);
          if (!r.out.trim().startsWith("[")) {
            if (/no checks reported/i.test(r.err)) return [];
            throw new Error(r.err || "gh pr checks failed");
          }
          return JSON.parse(r.out);
        });
        if (!this.head) this.head = (await gh(root, ["pr", "view", String(number), ...this.R, "--json", "headRefName", "--jq", ".headRefName"], on)).out.trim() || null;
        this.error = null;
      } catch (e) { this.error = String(e?.message ?? e).slice(0, 300); }
      finally { this.loading = false; cx.notify(); }
    });
  }

  failing() { return (this.checks ?? []).filter((c) => c.bucket === "fail").length; }

  rerun(c, cx) {
    const id = runId(c.link);
    cx.spawn(async (cx) => {
      const r = await gh(this.p.root, ["run", "rerun", id, "--failed", ...this.R], this.p.on);
      notify({ title: r.ok ? "Rerunning failed jobs" : "Rerun failed", body: r.ok ? str(c.workflow) : r.err.slice(0, 300), level: r.ok ? "info" : "error" });
      this.load(cx, true);
    });
  }

  async fix(c) {
    const id = runId(c.link), ref = this.p.slug ? `-R ${this.p.slug} ` : "";
    const task = `The check "${c.name}" (${c.workflow}) is failing on pull request #${this.p.number} (${c.link}). Read the failure with \`gh run view ${id} ${ref}--log-failed\`, find the root cause, fix it, and commit. Do not push.`;
    const repo = this.p.root ? await repoInfo(this.p.root, this.p.on).catch(() => null) : null;
    if (repo && this.head) startWork({ repo, branch: this.head, pr: this.p.number, task, name: `fix ${c.name}`.slice(0, 40) });
    else startHere({ task, name: `fix ${c.name}`.slice(0, 40), on: this.p.on });
  }

  row(c, i, t) {
    const open = this.expanded === i, id = runId(c.link);
    return v_flex().id(`ck-${i}`).flex_none().mx(6).px(8).py(6).gap(4).rounded(7).cursor_pointer()
      .when(open, (e) => e.bg(t.selected)).hover((s) => s.bg(open ? t.selected : t.hover))
      .on_click((_e, cx) => { this.expanded = open ? null : i; cx.notify(); })
      .child(h_flex().gap(7).items_center()
        .child(c.bucket === "pending" ? svg(icon("spinner")).size(13).flex_none().text_color(t.working).spin(1200)
          : svg(icon(glyph(c.bucket))).size(13).flex_none().text_color(checkColor(c.bucket)))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).child(str(c.name)))
        .child(div().text_size(11).text_color(t.dim).child(duration(c.startedAt, c.completedAt))))
      .child(h_flex().pl(20).gap(6).text_size(11).text_color(t.dim)
        .child(div().text_color(t.muted).child(str(c.workflow || c.description)))
        .child(div().flex_1()).child(str(c.event)).child(c.completedAt ? ago(c.completedAt) : ""))
      .when(open, (e) => e.child(h_flex().pl(20).pt(4).gap(5).flex_wrap()
        .child(button(`ck-web-${i}`, "Open", () => openUrl(c.link), { glyph: "external" }))
        .when(Boolean(id), (e) => e
          .child(button(`ck-log-${i}`, c.bucket === "fail" ? "Failed logs" : "Logs", () => openTerminal(pagedArgv(`gh run view ${id} ${this.R.join(" ")} ${c.bucket === "fail" ? "--log-failed" : "--log"}`), this.p.root), { glyph: "terminal" }))
          .when(c.bucket === "pending", (e) => e.child(button(`ck-watch-${i}`, "Watch", () => openTerminal(["gh", "run", "watch", id, ...this.R], this.p.root, "down"), { glyph: "eye" })))
          .when(c.bucket === "fail" || c.bucket === "cancel", (e) => e.child(button(`ck-rerun-${i}`, "Rerun failed", (_e, cx) => this.rerun(c, cx), { glyph: "refresh" })))
          .when(c.bucket === "fail", (e) => e.child(button(`ck-fix-${i}`, "Fix with agent", () => this.fix(c), { glyph: "agent", primary: true }))))));
  }

  render(_cx) {
    const t = theme(), list = this.checks ?? [];
    const blocks = [];
    for (const [bucket, label] of GROUPS) {
      const group = list.filter((c) => (c.bucket ?? "pending") === bucket);
      if (!group.length) continue;
      blocks.push(h_flex().flex_none().px(14).pt(10).pb(2).gap(6).text_size(10.5).font_semibold().text_color(bucket === "fail" ? t.blocked : t.dim)
        .child(label.toUpperCase()).child(div().font_medium().child(String(group.length))));
      for (const c of group) blocks.push(this.row(c, list.indexOf(c), t));
    }
    return v_flex().flex_1().min_h(0)
      .when(Boolean(this.error), (e) => e.child(errorBox(this.error)))
      .child(list.length ? scrollArea("ck-list", blocks)
        : div().p(14).text_size(12).text_color(t.dim).child(this.checks === null ? "Loading checks…" : "No checks reported for this pull request."));
  }
}

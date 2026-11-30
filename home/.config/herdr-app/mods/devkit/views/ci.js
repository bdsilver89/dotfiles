// GitHub Actions runs for this branch (or all branches): jobs on expand,
// logs and live watch in a split, rerun failed jobs, hand a failure to an
// agent, and a notification when a run on your branch finishes.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, window, notify } from "../lib/host.js";
import { location, locationKey, repoInfo, openUrl, openTerminal, pagedArgv, ago, icon, invalidate, gh } from "../lib/ctx.js";
import { listRuns, runJobs } from "../lib/github.js";
import { startWork, startHere } from "../lib/work.js";
import { header, iconButton, segmented, button, empty, errorBox, scrollArea, checkColor, str } from "../lib/ui.js";

const SCOPES = [{ id: "branch", label: "This branch" }, { id: "all", label: "All branches" }];
const state = (r) => (r.status === "completed" ? r.conclusion || "completed" : r.status);
const glyph = (s) => (s === "success" ? "check" : ["failure", "timed_out", "startup_failure", "cancelled"].includes(s) ? "x" : s === "skipped" ? "skip" : "dot");
const duration = (a, b) => {
  const s = Math.max(0, (Date.parse(b) - Date.parse(a)) / 1000);
  return !isFinite(s) || !s ? "" : s < 60 ? `${Math.round(s)}s` : `${Math.floor(s / 60)}m${String(Math.round(s % 60)).padStart(2, "0")}s`;
};

export default class Ci {
  init(_p, cx) {
    this.scope = "branch"; this.runs = null; this.key = null; this.expanded = null; this.jobs = {}; this.seen = new Map(); this.tick = 0;
    cx.timer.every(15000, (cx) => {
      if (window()?.visible === false) return;
      const active = (this.runs ?? []).some((r) => r.status !== "completed");
      if (active || ++this.tick % 4 === 0) this.load(cx, true);
    });
  }

  load(cx, force = false) {
    const key = `${locationKey()}|${this.scope}`, { cwd, on } = location();
    if (key !== this.key) { this.key = key; this.runs = null; this.error = null; this.expanded = null; this.seen = new Map(); }
    if (this.loading === key) return;
    this.loading = key;
    cx.spawn(async (cx) => {
      try {
        const repo = await repoInfo(cwd, on);
        if (this.key !== key) return;
        this.repo = repo;
        if (!repo?.slug) { this.runs = []; this.error = repo ? "No GitHub remote named origin" : null; return; }
        const branch = this.scope === "branch" ? repo.branch : null;
        if (this.scope === "branch" && !branch) { this.runs = []; this.error = "Detached HEAD: no branch to show"; return; }
        if (force) invalidate(`runs:${repo.root}`);
        const runs = await listRuns(repo, branch);
        if (this.key !== key) return;
        this.announce(runs, repo);
        this.runs = runs; this.error = null;
        if (this.expanded) this.loadJobs(this.expanded, cx, true);
      } catch (e) { if (this.key === key) this.error = String(e?.message ?? e).slice(0, 400); }
      finally { if (this.loading === key) this.loading = false; cx.notify(); }
    });
  }

  // Toast when a run we saw in progress on the checked-out branch completes.
  announce(runs, repo) {
    for (const r of runs) {
      const before = this.seen.get(r.databaseId);
      if (before && before !== "completed" && r.status === "completed" && r.headBranch === repo.branch) {
        const ok = r.conclusion === "success";
        notify({ title: `${r.workflowName} ${ok ? "passed" : r.conclusion}`, body: `${repo.branch} · ${r.displayTitle}`, level: ok ? "success" : "error",
          action: { name: "devkit.ci" } });
      }
      this.seen.set(r.databaseId, r.status);
    }
  }

  loadJobs(id, cx, force = false) {
    if (force) invalidate(`jobs:${this.repo.root}:${id}`);
    cx.spawn(async (cx) => {
      try { this.jobs[id] = await runJobs(this.repo, id); }
      catch (e) { this.jobs[id] = { error: String(e?.message ?? e) }; }
      cx.notify();
    });
  }

  rerun(r, cx) {
    cx.spawn(async (cx) => {
      const res = await gh(this.repo.root, ["run", "rerun", String(r.databaseId), "--failed"], this.repo.on);
      notify({ title: res.ok ? "Rerunning failed jobs" : "Rerun failed", body: res.ok ? r.workflowName : res.err.slice(0, 300), level: res.ok ? "info" : "error" });
      this.load(cx, true);
    });
  }

  fix(r) {
    const task = `The GitHub Actions run "${r.workflowName}" (${r.url}) failed on branch ${r.headBranch} at ${r.headSha.slice(0, 7)}. Read the failure with \`gh run view ${r.databaseId} --log-failed\`, find the root cause, fix it, and commit. Do not push.`;
    const name = `fix ${r.workflowName}`.slice(0, 40);
    if (r.headBranch === this.repo.branch) startHere({ task, name, folder: this.repo.root, on: this.repo.on });
    else startWork({ repo: this.repo, branch: r.headBranch, task, name });
  }

  jobList(id, t) {
    const jobs = this.jobs[id];
    if (!jobs) return [div().pl(20).text_size(11).text_color(t.dim).child("Loading jobs…")];
    if (jobs.error) return [div().pl(20).text_size(11).text_color(t.blocked).child(str(jobs.error))];
    return jobs.map((j) => {
      const s = state(j), failed = (j.steps ?? []).filter((st) => st.conclusion === "failure");
      return v_flex().pl(20).gap(2)
        .child(h_flex().id(`job-${j.databaseId}`).gap(6).items_center().text_size(11.5).cursor_pointer().hover((st) => st.text_color(t.accent))
          .on_click((_e, cx) => { cx.stop_propagation(); openUrl(j.url); })
          .child(svg(icon(glyph(s))).size(11).flex_none().text_color(checkColor(s)))
          .child(div().flex_1().min_w(0).truncate().child(str(j.name)))
          .child(div().text_size(10.5).text_color(t.dim).child(duration(j.startedAt, j.completedAt || new Date().toISOString()))))
        .children(failed.map((st) => div().pl(17).text_size(10.5).text_color(t.blocked).truncate().child(`✗ ${st.name}`)));
    });
  }

  row(r, t) {
    const open = this.expanded === r.databaseId, s = state(r), failed = ["failure", "timed_out", "startup_failure"].includes(s), running = r.status !== "completed";
    return v_flex().id(`run-${r.databaseId}`).flex_none().mx(6).px(8).py(7).gap(4).rounded(7).cursor_pointer()
      .when(open, (e) => e.bg(t.selected)).hover((st) => st.bg(open ? t.selected : t.hover))
      .on_click((_e, cx) => { this.expanded = open ? null : r.databaseId; if (!open) this.loadJobs(r.databaseId, cx); cx.notify(); })
      .child(h_flex().gap(7).items_center()
        .child(running ? svg(icon("spinner")).size(13).flex_none().text_color(t.working).spin(1200) : svg(icon(glyph(s))).size(13).flex_none().text_color(checkColor(s)))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).child(str(r.displayTitle))))
      .child(h_flex().gap(6).pl(20).items_center().text_size(11).text_color(t.dim)
        .child(div().text_color(t.muted).truncate().child(str(r.workflowName)))
        .when(this.scope === "all", (e) => e.child(div().max_w(120).truncate().child(str(r.headBranch))))
        .child(div().flex_1())
        .child(r.event ?? "").child(running ? s.replace("_", " ") : duration(r.createdAt, r.updatedAt)).child(div().w(24).text_right().child(ago(r.createdAt))))
      .when(open, (e) => e.children(this.jobList(r.databaseId, t))
        .child(h_flex().pl(20).pt(4).gap(5).flex_wrap()
          .child(button(`run-web-${r.databaseId}`, "Open", () => openUrl(r.url), { glyph: "external" }))
          .child(button(`run-log-${r.databaseId}`, failed ? "Failed logs" : "Logs", () => openTerminal(pagedArgv(`gh run view ${r.databaseId} ${failed ? "--log-failed" : "--log"}`), this.repo.root), { glyph: "terminal" }))
          .when(running, (e) => e.child(button(`run-watch-${r.databaseId}`, "Watch", () => openTerminal(["gh", "run", "watch", String(r.databaseId)], this.repo.root, "down"), { glyph: "eye" })))
          .when(failed || s === "cancelled", (e) => e.child(button(`run-rerun-${r.databaseId}`, "Rerun failed", (_e, cx) => this.rerun(r, cx), { glyph: "refresh" })))
          .when(failed, (e) => e.child(button(`run-fix-${r.databaseId}`, "Fix with agent", () => this.fix(r), { glyph: "agent", primary: true })))));
  }

  render(cx) {
    if (`${locationKey()}|${this.scope}` !== this.key) this.load(cx);
    const t = theme(), runs = this.runs ?? [];
    const failing = runs.filter((r) => ["failure", "timed_out"].includes(r.conclusion)).length, active = runs.filter((r) => r.status !== "completed").length;
    return v_flex().size_full().min_h(0).text_color(t.foreground)
      .child(header("CI",
        active ? div().text_size(11).text_color(t.working).child(`${active} running`) : null,
        failing ? div().text_size(11).text_color(t.blocked).child(`${failing} failed`) : null,
        iconButton("ci-refresh", "refresh", "Refresh", (_e, cx) => this.load(cx, true), { busy: this.loading })))
      .child(segmented("ci-scope", SCOPES, this.scope, (s, cx) => { this.scope = s; this.load(cx); cx.notify(); }))
      .when(this.scope === "branch" && Boolean(this.repo?.branch), (e) => e.child(div().px(12).pb(4).text_size(11).text_color(t.dim).truncate().child(str(this.repo.branch))))
      .when(Boolean(this.error), (e) => e.child(errorBox(this.error)))
      .child(runs.length ? scrollArea("ci-list", runs.map((r) => this.row(r, t)))
        : empty(this.runs === null || this.loading ? "Loading runs…" : !this.repo ? "No repository" : "No workflow runs"));
  }
}

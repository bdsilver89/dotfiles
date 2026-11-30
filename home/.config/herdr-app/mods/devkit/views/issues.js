// Issues from GitHub (this repo), Linear and Jira (assigned to you), open
// (grouped In progress / To do) or closed. Expanding one renders its
// description; Details opens the conversation in a pane. "Start" makes a
// worktree on a branch named after the issue and starts an agent with it.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, window } from "../lib/host.js";
import { location, locationKey, repoInfo, openUrl, ago, icon, invalidate, configVersion } from "../lib/ctx.js";
import { openSetup } from "./setup.js";
import { listIssues } from "../lib/github.js";
import { linearIssues, linearReady, jiraIssues, jiraReady } from "../lib/trackers.js";
import { startWork, startHere, slug } from "../lib/work.js";
import { workOn, goTo, workBadge, linkKey } from "../lib/links.js";
import { installedAgents, agentPicker } from "../lib/agents.js";
import { header, iconButton, segmented, button, pill, empty, errorBox, scrollArea, searchInput, newInput, markdown, filterRow, str } from "../lib/ui.js";
import { openDetail } from "./prs.js";
import { openBoard } from "./board.js";

const SETUP = {
  linear: "Linear isn't connected yet. Add a personal API key in Setup.",
  jira: "Jira isn't connected yet. Add your site, email and an API token in Setup.",
};

const flat = (s, n) => s.replace(/\s+/g, " ").trim().slice(0, n);

export default class Issues {
  init(_p, cx) {
    this.source = "github"; this.ghFilter = "all"; this.state = "open"; this.items = null; this.key = null; this.ready = {}; this.agents = [];
    this.query = ""; this.input = newInput("Filter issues", this, "typing");
    this.input.on("change", (_e, cx) => { this.query = this.input.value().trim().toLowerCase(); cx.notify(); });
    this.checkReady(cx);
    cx.timer.every(120000, (cx) => { if (window()?.visible !== false) this.load(cx); });
  }

  // Which trackers have credentials; re-run whenever Setup saves.
  checkReady(cx) {
    this.cfgv = configVersion();
    cx.spawn(async (cx) => {
      const [linear, jira] = await Promise.all([linearReady().catch(() => false), jiraReady().catch(() => false)]);
      this.ready = { linear, jira };
      if (this.source !== "github") this.load(cx, true);
      cx.notify();
    });
  }

  keyNow() { return `${this.source}|${this.ghFilter}|${this.state}|${this.source === "github" ? locationKey() : ""}`; }

  load(cx, force = false) {
    const key = this.keyNow(), { cwd, on } = location(), source = this.source;
    if (key !== this.key) { this.key = key; this.items = null; this.error = null; this.expanded = null; }
    if (this.loading === key && !force) return;
    this.loading = key;
    cx.spawn(async (cx) => {
      try {
        const repo = await repoInfo(cwd, on).catch(() => null);
        this.repo = repo;
        let items = [];
        if (source === "github") {
          if (!repo?.slug) { this.items = []; this.error = repo ? "No GitHub remote named origin" : null; return; }
          if (force) invalidate(`issues:${repo.root}`);
          items = (await listIssues(repo, this.ghFilter, this.state)).map((i) => ({
            id: `#${i.number}`, key: `#${i.number}`, number: i.number, title: i.title, url: i.url, state: i.state.toLowerCase(),
            stateKind: i.state === "CLOSED" ? "done" : (i.labels ?? []).some((l) => /in.?progress|doing|wip/i.test(l.name)) ? "progress" : "todo",
            reason: i.stateReason, labels: (i.labels ?? []).map((l) => l.name),
            updatedAt: i.updatedAt, body: i.body ?? "", branch: null,
          }));
        } else {
          if (force) invalidate(`${source}:`);
          items = await (source === "linear" ? linearIssues(this.state) : jiraIssues(this.state));
        }
        if (this.key !== key) return;
        this.items = items; this.error = null;
        this.agents = await installedAgents(repo?.on ?? null).catch(() => []);
      } catch (e) { if (this.key === key) this.error = String(e?.message ?? e).slice(0, 400); }
      finally { if (this.loading === key) this.loading = false; cx.notify(); }
    });
  }

  branchFor(i) {
    if (i.branch) return i.branch;
    return i.number ? `${i.number}-${slug(i.title, 40)}` : `${String(i.key ?? i.id ?? "issue").toLowerCase()}-${slug(i.title, 40)}`;
  }

  task(i) {
    const read = this.source === "github" ? ` Read the full issue with \`gh issue view ${i.number} --comments\`.` : "";
    const body = i.body ? ` Description: ${flat(i.body, 1500)}` : "";
    return `Work on ${i.key}: "${i.title}" (${i.url}).${read}${body} Plan the change, implement it with tests, and commit on this branch. Do not push.`;
  }

  async start(i, here) {
    const name = `${i.key} ${i.title}`.slice(0, 40), link = this.link(i);
    if (here) return startHere({ task: this.task(i), name, folder: this.repo?.root, on: this.repo?.on, link });
    if (!this.repo) return;
    startWork({ repo: this.repo, branch: this.branchFor(i), task: this.task(i), name, link });
  }

  link(i) { return linkKey(this.source, this.source === "github" ? `${this.repo?.slug}#${i.number}` : i.key); }
  work(i) { return workOn({ key: this.link(i), branch: this.repo ? this.branchFor(i) : null, on: this.repo?.on }); }

  row(i, t) {
    const open = this.expanded === i.id, work = this.work(i);
    const kindColor = i.stateKind === "progress" ? t.working : i.stateKind === "done" ? t.done : t.dim;
    return v_flex().id(`is-${i.id}`).flex_none().mx(6).px(8).py(7).gap(4).rounded(7).cursor_pointer()
      .when(open, (e) => e.bg(t.selected)).hover((s) => s.bg(open ? t.selected : t.hover))
      .on_click((_e, cx) => { this.expanded = open ? null : i.id; cx.notify(); })
      .child(h_flex().gap(7).items_center()
        .child(svg(icon(i.stateKind === "progress" ? "issue-progress" : i.stateKind === "done" ? (i.reason === "NOT_PLANNED" ? "issue-skipped" : "issue-closed") : "issue")).size(13).flex_none()
          .text_color(i.stateKind === "done" ? (i.reason === "NOT_PLANNED" ? t.dim : t.ansi5) : kindColor))
        .child(div().flex_none().text_size(11).text_color(t.dim).child(str(i.key)))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).child(str(i.title))))
      .child(h_flex().gap(5).pl(20).items_center().text_size(11).text_color(t.dim)
        .child(div().text_color(t.muted).child(str(i.state)))
        .children(i.labels.slice(0, 3).map((l) => pill(l, t.muted)))
        .child(div().flex_1()).when(Boolean(work), (e) => e.child(workBadge(work))).child(ago(i.updatedAt)))
      .when(open, (e) => e.child(div().id(`is-body-${i.id}`).on_click((_e, cx) => cx.stop_propagation()).cursor_default()
        .ml(20).mt(4).p(10).rounded(6).bg(t.background).border_1().border_color(t.border).max_h(320).overflow_hidden()
        .child(markdown(`is-md-${i.id}`, i.body ?? "", { max: 3000 }))))
      .when(open && i.stateKind !== "done", (e) => e.child(div().pl(20).pt(4).child(agentPicker(`is-ag-${i.id}`, this.agents))))
      .when(open, (e) => e.child(h_flex().pl(20).pt(4).gap(5).flex_wrap()
        .when(Boolean(work), (e) => e.child(button(`is-go-${i.id}`, work?.agent ? "Go to agent" : "Go to space", () => goTo(work), { glyph: "agent", primary: true })))
        .child(button(`is-detail-${i.id}`, "Details", () => this.detail(i), { glyph: "detail", primary: i.stateKind === "done" }))
        .child(button(`is-web-${i.id}`, "Open", () => openUrl(i.url), { glyph: "external" }))
        .when(i.stateKind !== "done", (e) => e
          .child(button(`is-start-${i.id}`, work ? "New agent in worktree" : "Start in worktree", () => this.start(i, false), { glyph: "agent", primary: !work, disabled: !this.repo }))
          .child(button(`is-here-${i.id}`, "Start here", () => this.start(i, true), { glyph: "agent" }))
          .child(div().text_size(10.5).text_color(t.dim).child(this.repo ? `→ ${this.branchFor(i)}` : "")))));
  }

  detail(i) {
    if (this.source === "github") openDetail({ source: "github", kind: "issue", root: this.repo.root, on: this.repo.on, number: i.number, title: i.title, url: i.url, body: i.body });
    else openDetail({ source: this.source, kind: "issue", key: i.key, uid: i.uid, title: i.title, url: i.url, body: i.body });
  }

  render(cx) {
    if (configVersion() !== this.cfgv) this.checkReady(cx);
    if (this.keyNow() !== this.key) this.load(cx);
    const t = theme();
    const sources = [{ id: "github", label: "GitHub" }, { id: "linear", label: "Linear" }, { id: "jira", label: "Jira" }];
    const needsSetup = this.source !== "github" && this.ready[this.source] === false;
    const q = this.query;
    const items = (this.items ?? []).filter((i) => !q || `${i.key} ${i.title} ${i.labels.join(" ")}`.toLowerCase().includes(q));
    const groups = this.state === "closed" ? [["Closed", items]]
      : [["In progress", items.filter((i) => i.stateKind === "progress")], ["To do", items.filter((i) => i.stateKind !== "progress")]];
    const section = (label, list) => h_flex().flex_none().px(14).pt(8).pb(2).gap(6).text_size(10.5).font_semibold().text_color(t.dim)
      .child(label.toUpperCase()).child(div().font_medium().child(String(list.length)));
    return v_flex().size_full().min_h(0).text_color(t.foreground)
      .child(header("Issues",
        this.source !== "github" ? button("is-board", this.source === "jira" ? "Sprint board" : "Cycle board", () => openBoard(this.source), { glyph: "columns" }) : null,
        iconButton("is-refresh", "refresh", "Refresh", (_e, cx) => this.load(cx, true), { busy: this.loading })))
      .child(segmented("is-source", sources, this.source, (s, cx) => { this.source = s; this.load(cx); cx.notify(); }))
      .child(h_flex().gap(0)
        .child(filterRow("is-state", [["open", "Open"], ["closed", "Closed"]], this.state, (v, cx) => { this.state = v; this.expanded = null; this.load(cx); cx.notify(); }))
        .when(this.source === "github", (e) => e.child(div().w(1).h(12).bg(t.border))
          .child(filterRow("is-gh", [["all", "Everyone"], ["mine", "Assigned to me"]], this.ghFilter, (v, cx) => { this.ghFilter = v; this.load(cx); cx.notify(); }))))
      .child(searchInput(this.input, this.typing))
      .when(needsSetup, (e) => e.child(empty(SETUP[this.source], button("is-setup", "Set up", () => openSetup(), { primary: true, glyph: "settings" }))))
      .when(!needsSetup && Boolean(this.error), (e) => e.child(errorBox(this.error)))
      .when(!needsSetup, (e) => e.child(items.length
        ? scrollArea("is-list", groups.filter(([, l]) => l.length).flatMap(([label, list]) => [section(label, list), ...list.map((i) => this.row(i, t))]))
        : empty(this.items === null || this.loading ? "Loading issues…" : "No issues")));
  }
}

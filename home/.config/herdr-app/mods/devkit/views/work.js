// The Work tab: every work item in one place. Sources (Inbox, PRs, GitHub
// issues, Linear, Jira) with saved views, a list grouped by status or a board,
// a details drawer, and the keyboard for all of it:
//   j/k ↓/↑ move   h/l ←/→ board column   Enter open   Esc close   / filter
//   1-9 view   [ ] source   b list/board   w has workspace   s start
//   g go to agent   o open in browser   m move   d details pane   r refresh
import { div, svg, image } from "gpui-kit";
import { v_flex, h_flex, Input } from "gpui-base";
import { theme, shared, setShared, window, nextCommand, checking, notify, openOverlay } from "../lib/host.js";
import { openUrl, ago, icon, locationKey, configVersion } from "../lib/ctx.js";
import { SOURCES, viewsFor, sourceReady, loadView, columnsOf, agentItems } from "../lib/workitems.js";
import { workOn, goTo, workBadge } from "../lib/links.js";
import { jiraMoves, jiraMove, linearMoves, linearMove, jiraClose, linearClose } from "../lib/boards.js";
import { gh, ghHost } from "../lib/ctx.js";
import { openDetail } from "../lib/open.js";
import { iconButton, button, pill, empty, errorBox, scrollArea, checkColor, newInput, str } from "../lib/ui.js";
import Detail from "./detail.js";
import AgentPanel from "./agentpanel.js";
import { readyPr } from "../lib/ship.js";
import { autoSettings, setAuto } from "../lib/auto.js";
import { openStart } from "./start.js";
import { confirmThen } from "../lib/confirm.js";
import { openNewIssue } from "./newissue.js";
import { comment, assignToMe, priorities, setPriority } from "../lib/issueops.js";
import { openSetup } from "./setup.js";

const STATE = "devkit.work";
const BOARD_W = 280;

export default class Work {
  init(_p, cx) {
    const saved = shared(STATE) ?? {}, req = shared("devkit.work.request");
    // A request made just before this tab opened (openWork({ source, mode })).
    this.requestAt = req?.at ?? 0;
    if (req && Date.now() - req.at < 30000) { if (req.source) saved.source = req.source; if (req.mode) saved.mode = req.mode; }
    this.source = saved.source ?? "inbox"; this.views = saved.views ?? {}; this.mode = saved.mode ?? "list"; this.hasWork = Boolean(saved.hasWork); this.onlyMine = Boolean(saved.onlyMine);
    this.viewList = []; this.result = null; this.selected = null; this.drawer = null; this.moves = null;
    this.query = ""; this.filter = newInput("Filter  /", this, "typing");
    this.filter.on("change", (_e, cx) => { this.query = this.filter.value().trim().toLowerCase(); cx.notify(); });
    this.filter.on("submit", (_e, cx) => { this.handle.focus(); cx.notify(); });
    this.handle = cx.focus_handle();
    this.commentInput = newInput("Comment…  (Enter to post)", this, "typingComment");
    this.commentInput.on("submit", (_e, cx) => this.postComment(cx));
    this.switchSource(this.source, cx);
    cx.timer.every(60000, (cx) => { if (window()?.visible !== false) this.load(cx); });
    if (checking()) return;
    cx.spawn(async (cx) => { for (;;) { const c = await nextCommand(); if (c === "focus") this.handle.focus(); cx.notify(); } });
  }

  close() { this.drawer?.close?.(); }

  save() { setShared(STATE, { source: this.source, views: this.views, mode: this.mode, hasWork: this.hasWork, onlyMine: this.onlyMine }); }

  // Whether this view's items know their assignee (so "Only mine" can apply).
  knowsMine() { return (this.result?.items ?? []).some((i) => typeof i.mine === "boolean"); }

  switchSource(source, cx) {
    this.source = source; this.result = null; this.error = null; this.selected = null; this.closeDrawer(); this.save();
    // A slower, earlier switch must not overwrite a newer one: apply results only
    // if this is still the shown source.
    cx.spawn(async (cx) => {
      const [ready, views] = await Promise.all([sourceReady(source), viewsFor(source)]);
      if (this.source !== source) return;
      this.ready = ready; this.viewList = views;
      if (!this.viewList.some((v) => v.id === this.views[source])) this.views[source] = this.viewList[0]?.id;
      this.load(cx);
      cx.notify();
    });
    cx.notify();
  }

  view() { return this.viewList.find((v) => v.id === this.views[this.source]) ?? this.viewList[0]; }

  setView(id, cx) { this.views[this.source] = id; this.save(); this.result = null; this.selected = null; this.closeDrawer(); this.load(cx); cx.notify(); }

  load(cx, force = false) {
    const source = this.source, view = this.view(), key = `${source}|${view?.id}|${locationKey()}`;
    if (!view || !this.ready) return;
    this.key = key; this.loading = true;
    cx.spawn(async (cx) => {
      try {
        const r = await loadView(source, view, { force, jiraBoardId: shared("devkit.board.jira.board"), linearTeamId: shared("devkit.board.linear.board") });
        if (this.key !== key) return;
        this.result = r; this.error = null;
        if (this.selected && !r.items.some((i) => i.id === this.selected)) this.selected = null;
      } catch (e) { if (this.key === key) this.error = String(e?.message ?? e).slice(0, 400); }
      finally { if (this.key === key) this.loading = false; cx.notify(); }
    });
  }

  // Items after the filter and "has workspace", in display order.
  items() {
    const q = this.query;
    return (this.result?.items ?? []).filter((i) => {
      if (this.hasWork && !workOn({ key: i.link, branch: i.branch })) return false;
      if (this.onlyMine && i.mine === false) return false;
      return !q || [i.key, i.title, i.assignee, i.status, i.repo, ...(i.labels ?? [])].map(str).join(" ").toLowerCase().includes(q);
    });
  }

  columns(items) {
    const cols = columnsOf(this.result ?? { items: [] });
    return cols.map((name) => ({ name, items: items.filter((i) => i.group === name) }));
  }

  // The order j/k walks: grouped list order, or column by column on the board.
  order(items) { return this.columns(items).flatMap((c) => c.items); }

  selectedItem() { return (this.result?.items ?? []).find((i) => i.id === this.selected) ?? null; }

  select(item, cx, open = false) {
    if (open && item && this.drawerFor === item.id) { this.closeDrawer(); cx.notify(); return; }
    this.selected = item?.id ?? null; this.moves = null;
    if (open && item) this.openDrawer(item, cx);
    else if (this.drawer && item) this.openDrawer(item, cx);
    cx.notify();
  }

  openDrawer(item, cx) {
    if (this.drawerFor === item.id) return;
    this.closeDrawer();
    const p = item.source === "linear" || item.source === "jira"
      ? { source: item.source, kind: "issue", key: item.key, uid: item.uid, title: item.title, url: item.url, body: item.body }
      : { source: "github", kind: item.kind === "pr" ? "pr" : "issue", slug: item.slug, number: item.number, title: item.title, url: item.url, body: item.body };
    if (item.kind === "other") { this.drawer = null; this.drawerFor = item.id; return; }
    if (item.kind === "agent") { this.drawer = new AgentPanel(item); this.drawer.init(cx); this.drawerFor = item.id; return; }
    this.drawer = new Detail(); this.drawer.init(p, cx); this.drawerFor = item.id;
  }

  closeDrawer() { this.drawer?.close?.(); this.drawer = null; this.drawerFor = null; this.moves = null; }

  loadMoves(item, cx) {
    if (item.source === "jira") cx.spawn(async (cx) => { this.moves = await jiraMoves(item.key).catch(() => []); cx.notify(); });
    else if (item.source === "linear" && this.result?.team) this.moves = linearMoves(this.result.team).filter((m) => m.name !== item.status);
    else this.moves = [];
    cx.notify();
  }

  // Merge, auto-merge and close confirm first; gh runs where it's logged in.
  prAction(item, what, cx) {
    cx.spawn(async (cx) => {
      try {
        const where = await ghHost();
        if (what === "ready") { await readyPr(where, item.slug, item.number); notify({ title: `${item.key} is ready for review`, level: "success", timeout: 3000 }); this.load(cx, true); return; }
        if (what === "close") return confirmThen(`Close ${item.key}?`, `${item.title}. It can be reopened on GitHub.`, { type: "close-pr", where, slug: item.slug, number: item.number });
        const auto = what === "auto";
        confirmThen(auto ? `Turn on auto-merge for ${item.key}?` : `Merge ${item.key}?`,
          `${item.title}. ${auto ? "GitHub merges it once required checks and reviews pass." : "Merges now with a method this repository allows."}${item.checks === "fail" ? " Checks are failing." : ""}`,
          { type: "merge-pr", where, slug: item.slug, number: item.number, auto });
      } catch (e) { notify({ title: "PR action failed", body: String(e?.message ?? e).slice(0, 300), level: "error" }); }
      cx.notify();
    });
  }

  // Worktrees of merged or closed PRs: close their spaces, remove the checkouts
  // (never with uncommitted changes) and delete branches git sees as merged.
  stale() { return (this.result?.items ?? []).filter((i) => i.kind === "pr" && i.done && i.hasTree); }

  cleanup(items) {
    const repo = this.result?.repo;
    if (!repo || !items.length) return;
    confirmThen(items.length === 1 ? "Remove this worktree?" : `Remove ${items.length} worktrees?`,
      `${items.map((i) => `${i.key} ${i.branch}`).join(", ")}. Closes their spaces (ending any agents there), removes the checkouts, and deletes branches git sees as merged. Checkouts with uncommitted changes are skipped.`,
      { type: "remove-worktrees", repo, branches: items.map((i) => i.branch) });
  }

  // One change at the source, then the item and its drawer reload.
  act(label, fn, cx) {
    if (this.acting) return;
    this.acting = label; cx.notify();
    cx.spawn(async (cx) => {
      try { await fn(); notify({ title: label, level: "success", timeout: 2500 }); this.drawer?.load?.(cx, true); this.load(cx, true); }
      catch (e) { notify({ title: `${label} failed`, body: String(e?.message ?? e).slice(0, 300), level: "error" }); }
      finally { this.acting = null; this.prios = null; cx.notify(); }
    });
  }

  postComment(cx) {
    const item = this.selectedItem(), text = this.commentInput.value().trim();
    if (!item || !text) return;
    this.act(`Commented on ${item.key}`, async () => { await comment(item, text); this.commentInput.set_value(""); }, cx);
  }

  loadPriorities(item, cx) {
    this.prios = [];
    cx.spawn(async (cx) => { this.prios = await priorities(item).catch(() => []); cx.notify(); });
    cx.notify();
  }

  // Closes the item at its source: Jira's Done transition, Linear's completed
  // state, or `gh issue close`.
  closeIssue(item, cx) {
    this.closing = true; cx.notify();
    cx.spawn(async (cx) => {
      try {
        let to = "Closed";
        if (item.source === "jira") to = await jiraClose(item.key);
        else if (item.source === "linear") to = await linearClose(item.uid);
        else {
          const h = await ghHost();
          const r = await gh(h.cwd, ["issue", "close", String(item.number), "-R", item.slug], h.on);
          if (!r.ok) throw new Error(r.err || "gh issue close failed");
        }
        notify({ title: `${item.key} → ${to}`, level: "success", timeout: 2500 });
        this.closeDrawer(); this.load(cx, true);
      } catch (e) { notify({ title: `Couldn't close ${item.key}`, body: String(e?.message ?? e).slice(0, 300), level: "error" }); }
      finally { this.closing = false; cx.notify(); }
    });
  }

  move(item, m, cx) {
    cx.spawn(async (cx) => {
      try {
        if (item.source === "jira") await jiraMove(item.key, m.id); else await linearMove(item.uid, m.id);
        notify({ title: `${item.key} → ${m.to}`, level: "success", timeout: 2500 });
        this.moves = null; this.load(cx, true);
      } catch (e) { notify({ title: `Couldn't move ${item.key}`, body: String(e?.message ?? e).slice(0, 300), level: "error" }); }
    });
  }

  // Keyboard. Plain letters only: chords with ⌘/Ctrl/Alt belong to Herdr.
  key(e, cx) {
    if (this.typing || this.typingComment || this.drawer?.typing) {
      if (e.key === "escape") { this.filter.blur(); this.commentInput.blur(); this.drawer?.input?.blur(); this.handle.focus(); cx.stop_propagation(); cx.notify(); }
      return;
    }
    if (e.modifiers?.platform || e.modifiers?.control || e.modifiers?.alt) return;
    const items = this.items(), order = this.order(items), at = order.findIndex((i) => i.id === this.selected), item = order[at];
    const step = (d) => { const next = order[Math.max(0, Math.min(order.length - 1, (at < 0 ? (d > 0 ? -1 : order.length) : at) + d))]; if (next) this.select(next, cx); };
    const column = (d) => {
      const cols = this.columns(items).filter((c) => c.items.length);
      const ci = cols.findIndex((c) => c.items.some((i) => i.id === this.selected));
      const target = cols[Math.max(0, Math.min(cols.length - 1, (ci < 0 ? 0 : ci + d)))];
      if (target) { const row = ci < 0 ? 0 : Math.min(target.items.length - 1, Math.max(0, cols[ci].items.findIndex((i) => i.id === this.selected))); this.select(target.items[row], cx); }
    };
    const k = e.key;
    if (k === "j" || k === "down") step(1);
    else if (k === "k" || k === "up") step(-1);
    else if ((k === "h" || k === "left") && this.mode === "board") column(-1);
    else if ((k === "l" || k === "right") && this.mode === "board") column(1);
    else if ((k === "enter" || k === "space") && item) this.select(item, cx, true);
    else if (k === "escape") { if (this.moves) this.moves = null; else this.closeDrawer(); }
    else if (k === "/") { this.filter.focus(); }
    else if (k === "b") { this.mode = this.mode === "board" ? "list" : "board"; this.save(); }
    else if (k === "w") { this.hasWork = !this.hasWork; this.save(); }
    else if (k === "a") { this.onlyMine = !this.onlyMine; this.save(); }
    else if (k === "n") openNewIssue(["github", "jira", "linear"].includes(this.source) ? this.source : undefined);
    else if (item && k === "c" && this.drawerFor) this.commentInput.focus();
    else if (k === "r") this.load(cx, true);
    else if (k === "[" || k === "]") { const i = SOURCES.findIndex((s) => s.id === this.source); this.switchSource(SOURCES[(i + (k === "]" ? 1 : SOURCES.length - 1)) % SOURCES.length].id, cx); }
    else if (/^[1-9]$/.test(k) && this.viewList[Number(k) - 1]) this.setView(this.viewList[Number(k) - 1].id, cx);
    else if (item && k === "o") openUrl(item.url);
    else if (item && k === "s") openStart(item);
    else if (item && k === "g") { const w = workOn({ key: item.link, branch: item.branch }); if (w) goTo(w); }
    else if (item && k === "d") this.detailPane(item);
    else if (item && k === "m" && (item.source === "jira" || item.source === "linear")) { this.openDrawer(item, cx); this.loadMoves(item, cx); }
    else return;
    cx.stop_propagation(); cx.notify();
  }

  detailPane(item) {
    if (item.source === "linear" || item.source === "jira") openDetail({ source: item.source, kind: "issue", key: item.key, uid: item.uid, title: item.title, url: item.url, body: item.body });
    else openDetail({ source: "github", kind: item.kind === "pr" ? "pr" : "issue", slug: item.slug, number: item.number, title: item.title, url: item.url, body: item.body });
  }

  glyph(i, t) {
    if (i.kind === "agent") {
      const color = { blocked: t.blocked, done: t.done, working: t.working }[i.status] ?? t.idle;
      return h_flex().flex_none().gap(4).items_center()
        .child(i.status === "working" ? svg(icon("spinner")).size(10).text_color(color).spin(900) : div().size(7).rounded(4).bg(color))
        .child(i.program?.icon ? (i.program.tint ? svg(i.program.icon).size(13) : image(i.program.icon).size(13)) : svg(icon("agent")).size(13).text_color(t.muted));
    }
    if (i.kind === "pr") return svg(icon(i.group === "Merged" ? "pr-merged" : i.group === "Closed" ? "pr-closed" : i.draft ? "pr-draft" : "pr")).size(13).flex_none()
      .text_color(i.group === "Merged" ? t.ansi5 : i.group === "Closed" ? t.blocked : i.draft ? t.dim : t.done);
    if (i.kind === "other") return svg(icon("chat")).size(13).flex_none().text_color(t.muted);
    return svg(icon(i.done ? "issue-closed" : i.statusKind === "progress" ? "issue-progress" : "issue")).size(13).flex_none().text_color(i.done ? t.ansi5 : i.statusKind === "progress" ? t.working : t.dim);
  }

  row(i, t) {
    const on = this.selected === i.id, work = i.kind === "agent" ? null : workOn({ key: i.link, branch: i.branch });
    return h_flex().id(`wk-${i.id}`).flex_none().h(34).mx(6).px(10).gap(8).items_center().rounded(6).cursor_pointer()
      .bg(on ? t.selected : t.background).border_1().border_color(on ? t.accent + "88" : t.background).hover((s) => s.bg(on ? t.selected : t.hover))
      .on_click((e, cx) => { this.handle.focus(); this.select(i, cx, true); })
      .child(this.glyph(i, t))
      .child(div().w(72).flex_none().truncate().text_size(11.5).text_color(t.dim).child(str(i.key)))
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).child(str(i.title)))
      .when(Boolean(i.why), (e) => e.child(pill(i.why, i.needs ? t.blocked : t.muted)))
      .when(i.checks && i.checks !== "none", (e) => e.child(svg(icon(i.checks === "pass" ? "check" : i.checks === "fail" ? "x" : "dot")).size(12).flex_none().text_color(checkColor(i.checks))))
      .when(Boolean(work), (e) => e.child(workBadge(work)))
      .when(Boolean(i.repo) && this.source !== "prs" && this.source !== "github", (e) => e.child(div().max_w(110).truncate().text_size(11).text_color(t.dim).child(str(i.repo))))
      .when(Boolean(i.assignee), (e) => e.child(div().max_w(120).truncate().text_size(11).text_color(t.muted).child(str(i.assignee))))
      .child(div().w(30).flex_none().text_right().text_size(11).text_color(t.dim).child(ago(i.updatedAt)));
  }

  card(i, t) {
    const on = this.selected === i.id, work = i.kind === "agent" ? null : workOn({ key: i.link, branch: i.branch });
    return v_flex().id(`wc-${i.id}`).flex_none().mx(6).mb(6).p(9).gap(5).rounded(8).cursor_pointer()
      .bg(t.background).border_1().border_color(on ? t.accent : t.border).hover((s) => s.border_color(t.accent))
      .on_click((e, cx) => { this.handle.focus(); this.select(i, cx, true); })
      .child(h_flex().gap(6).items_center().text_size(10.5).text_color(t.dim)
        .child(this.glyph(i, t)).child(div().font_semibold().child(str(i.key))).child(div().flex_1())
        .when(i.checks && i.checks !== "none", (e) => e.child(svg(icon(i.checks === "pass" ? "check" : i.checks === "fail" ? "x" : "dot")).size(11).text_color(checkColor(i.checks)))))
      .child(div().text_size(12.5).child(str(i.title)))
      .child(h_flex().gap(6).items_center().text_size(11).text_color(t.dim)
        .child(div().flex_1().min_w(0).truncate().child(str(i.assignee ?? "Unassigned"))).when(Boolean(work), (e) => e.child(workBadge(work))));
  }

  list(items, t) {
    const blocks = [];
    for (const c of this.columns(items)) {
      if (!c.items.length) continue;
      blocks.push(h_flex().flex_none().px(16).pt(12).pb(4).gap(6).text_size(10.5).font_semibold().text_color(t.dim)
        .child(c.name.toUpperCase()).child(div().font_medium().child(String(c.items.length))));
      for (const i of c.items) blocks.push(this.row(i, t));
    }
    return scrollArea("wk-list", blocks);
  }

  board(items, t) {
    return div().flex_1().min_h(0).child(h_flex().id("wk-board").size_full().px(8).py(8).gap(8).items_start().overflow_x_scrollbar()
      .children(this.columns(items).map((c, n) => v_flex().w(BOARD_W).flex_none().h_full().rounded(10).bg(t.surface).border_1().border_color(t.border)
        .child(h_flex().h(34).flex_none().px(10).gap(6).items_center().border_b(1).border_color(t.border)
          .child(div().text_size(12).font_semibold().truncate().child(str(c.name))).child(div().text_size(11).text_color(t.dim).child(String(c.items.length))))
        .child(c.items.length ? div().flex_1().min_h(0).pt(6).flex().flex_col().child(scrollArea(`wk-col-${n}`, c.items.map((i) => this.card(i, t))))
          : div().p(12).text_size(11).text_color(t.dim).child("Empty")))));
  }

  drawerView(item, t) {
    if (item.kind === "agent") {
      if (this.drawer) this.drawer.item = item; // live status, title and branch
      return v_flex().w(520).flex_none().h_full().border_l(1).border_color(t.border).bg(t.background).relative()
        .child(this.drawer ? div().flex_1().min_h(0).flex().flex_col().child(this.drawer.render(null)) : div())
        .child(div().absolute().top(6).right(6).child(iconButton("wd-close-agent", "close", "Close (Esc)", (_e, cx) => { this.closeDrawer(); cx.notify(); })));
    }
    const work = workOn({ key: item.link, branch: item.branch }), movable = item.source === "jira" || item.source === "linear";
    return v_flex().w(480).flex_none().h_full().border_l(1).border_color(t.border).bg(t.background)
      .child(h_flex().flex_none().px(12).py(8).gap(5).flex_wrap().items_center().border_b(1).border_color(t.border).bg(t.chrome)
        .when(Boolean(work), (e) => e.child(button("wd-go", work?.agent ? "Go to agent  g" : "Go to space  g", () => goTo(work), { glyph: "agent", primary: true })))
        .when(!item.done && item.kind !== "other", (e) => e.child(button("wd-start", work ? "New agent  s" : "Start  s", () => openStart(item), { glyph: "agent", primary: !work })))
        .when(item.kind === "pr" && !item.done, (e) => e
          .when(item.draft, (e) => e.child(button("wd-ready", "Ready for review", (_e, cx) => this.prAction(item, "ready", cx), { glyph: "check" })))
          .when(!item.draft, (e) => e
            .child(button("wd-merge", "Merge", (_e, cx) => this.prAction(item, "merge", cx), { glyph: "pr-merged", primary: item.checks === "pass" }))
            .child(button("wd-auto", "Auto-merge", (_e, cx) => this.prAction(item, "auto", cx), { glyph: "pr-merged" })))
          .child(button("wd-closepr", "Close PR", (_e, cx) => this.prAction(item, "close", cx), { glyph: "pr-closed" }))
          .child(button("wd-comments", "Address comments", () => openStart(item, "comments"), { glyph: "chat" }))
          .when(item.checks === "fail", (e) => e.child(button("wd-ci", "Fix CI", () => openStart(item, "ci"), { glyph: "ci" }))))
        .when(movable, (e) => e.child(button("wd-move", "Move  m", (_e, cx) => this.loadMoves(item, cx), { glyph: "columns" })))
        .when(item.kind !== "other" && item.mine !== true, (e) => e.child(button("wd-assign", this.acting?.startsWith("Assigned") ? "Assigning…" : "Assign me",
          (_e, cx) => this.act(`Assigned ${item.key} to you`, () => assignToMe(item), cx), { glyph: "agent" })))
        .when(movable, (e) => e.child(button("wd-prio", "Priority", (_e, cx) => this.loadPriorities(item, cx), { glyph: "columns" })))
        .when(item.kind === "pr" && item.done && item.hasTree, (e) => e.child(button("wd-rm", "Remove worktree", () => this.cleanup([item]), { glyph: "close" })))
        .when(item.kind === "issue" && !item.done, (e) => e.child(button("wd-done", this.closing ? "Closing…" : "Close issue", (_e, cx) => this.closeIssue(item, cx), { glyph: "check", disabled: Boolean(this.closing) })))
        .child(button("wd-web", "Open  o", () => openUrl(item.url), { glyph: "external" }))
        .child(button("wd-pane", "Pane  d", () => this.detailPane(item), { glyph: "split" }))
        .child(div().flex_1())
        .child(iconButton("wd-close", "close", "Close (Esc)", (_e, cx) => { this.closeDrawer(); cx.notify(); })))
      .when(Array.isArray(this.moves), (e) => e.child(h_flex().flex_none().px(12).py(6).gap(5).flex_wrap().items_center().border_b(1).border_color(t.border).text_size(11)
        .child(div().text_color(t.dim).child("Move to"))
        .children(this.moves.length ? this.moves.map((m) => div().id(`wd-mv-${m.id}`).px(8).h(22).flex().items_center().rounded(11).border_1().border_color(t.border)
          .cursor_pointer().text_color(t.muted).hover((s) => s.border_color(t.accent).text_color(t.foreground))
          .on_click((_e, cx) => this.move(item, m, cx)).child(str(m.name))) : [div().text_color(t.dim).child("Loading transitions…")])))
      .when(Array.isArray(this.prios), (e) => e.child(h_flex().flex_none().px(12).py(6).gap(5).flex_wrap().items_center().border_b(1).border_color(t.border).text_size(11)
        .child(div().text_color(t.dim).child("Priority"))
        .children(this.prios.length ? this.prios.map((p) => div().id(`wd-pr-${p.id}`).px(8).h(22).flex().items_center().rounded(11).border_1().border_color(t.border)
          .cursor_pointer().text_color(t.muted).hover((s) => s.border_color(t.accent).text_color(t.foreground))
          .on_click((_e, cx) => this.act(`${item.key} priority → ${p.name}`, () => setPriority(item, p), cx)).child(str(p.name))) : [div().text_color(t.dim).child("Loading…")])))
      .child(this.drawer ? div().flex_1().min_h(0).flex().flex_col().child(this.drawer.render(null))
        : v_flex().p(16).gap(8).child(div().text_size(15).font_semibold().child(str(item.title))).child(div().text_size(12).text_color(t.dim).child(str(item.why))))
      .when(item.kind !== "other", (e) => e.child(h_flex().flex_none().p(8).gap(6).border_t(1).border_color(t.border).bg(t.chrome)
        .child(div().flex_1().min_w(0).h(28).px(8).flex().items_center().rounded(6).border_1().border_color(this.typingComment ? t.accent : t.border).bg(t.background).cursor_text()
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(Input.new(this.commentInput).h_full().w_full().text_size(12).text_color(t.foreground)))
        .child(button("wd-comment", this.acting?.startsWith("Commented") ? "Posting…" : "Comment", (_e, cx) => this.postComment(cx), { primary: true }))));
  }

  toolbar(t) {
    const inbox = Number(shared("devkit.inbox.count")) || 0;
    const tab = (id, label, on, onClick, extra) => h_flex().id(id).h(28).px(11).gap(6).items_center().rounded(7).cursor_pointer().text_size(12.5)
      .bg(on ? t.selected : t.chrome).text_color(on ? t.foreground : t.muted).hover((s) => s.bg(on ? t.selected : t.hover)).on_click(onClick).child(label)
      .when(Boolean(extra), (e) => e.child(extra));
    return h_flex().h(44).flex_none().px(10).gap(4).items_center().bg(t.chrome).border_b(1).border_color(t.border)
      .children(SOURCES.map((s) => tab(`ws-${s.id}`, s.label, s.id === this.source, (_e, cx) => { this.handle.focus(); this.switchSource(s.id, cx); },
        s.id === "inbox" && inbox > 0 ? div().px(5).h(15).flex().items_center().rounded(8).bg(t.accent).text_color(t.accent_foreground).text_size(10).font_semibold().child(String(inbox)) : null)))
      .child(div().flex_1())
      .child(h_flex().p(2).gap(2).rounded(7).bg(t.raised).text_size(11.5)
        .children([["list", "List"], ["board", "Board"]].map(([m, label]) => div().id(`wm-${m}`).h(24).px(10).flex().items_center().rounded(5).cursor_pointer()
          .bg(this.mode === m ? t.background : t.raised).text_color(this.mode === m ? t.foreground : t.muted)
          .on_click((_e, cx) => { this.mode = m; this.save(); cx.notify(); }).child(label))))
      .when(this.knowsMine(), (e) => e.child(div().id("wk-mine").h(26).px(9).ml(4).flex().items_center().rounded(13).cursor_pointer().text_size(11.5).border_1()
        .border_color(this.onlyMine ? t.accent : t.border).bg(this.onlyMine ? t.accent + "22" : t.chrome).text_color(this.onlyMine ? t.foreground : t.muted)
        .tooltip("Only issues assigned to you (a)").on_click((_e, cx) => { this.onlyMine = !this.onlyMine; this.save(); cx.notify(); }).child("Only mine")))
      .child(div().id("wk-has").h(26).px(9).ml(4).flex().items_center().rounded(13).cursor_pointer().text_size(11.5).border_1()
        .border_color(this.hasWork ? t.accent : t.border).text_color(this.hasWork ? t.foreground : t.muted).tooltip("Only items with a workspace (w)")
        .on_click((_e, cx) => { this.hasWork = !this.hasWork; this.save(); cx.notify(); }).child("Has workspace"))
      .child(div().ml(4).child(button("wk-new", "New issue  n", () => openNewIssue(["github", "jira", "linear"].includes(this.source) ? this.source : undefined), { glyph: "plus" })))
      .child(iconButton("wk-setup", "settings", "Developer setup", () => openSetup()))
      .child(iconButton("wk-refresh", "refresh", "Refresh (r)", (_e, cx) => this.load(cx, true), { busy: this.loading }));
  }

  viewbar(t, count, total) {
    const v = this.view();
    return h_flex().h(40).flex_none().px(12).gap(5).items_center().border_b(1).border_color(t.border)
      .children(this.viewList.map((x, n) => h_flex().id(`wv-${x.id}`).h(24).px(9).gap(5).items_center().rounded(12).cursor_pointer().text_size(12)
        .border_1().border_color(x.id === v?.id ? t.accent : t.border).bg(x.id === v?.id ? t.accent + "22" : t.background)
        .text_color(x.id === v?.id ? t.foreground : t.muted).hover((s) => s.border_color(t.accent))
        .on_click((_e, cx) => { this.handle.focus(); this.setView(x.id, cx); })
        .when(n < 9, (e) => e.child(div().text_size(10).text_color(t.dim).child(String(n + 1)))).child(str(x.label))))
      .when((Boolean(v?.board) || this.source === "jira") && this.ready, (e) => e.child(h_flex().id("wk-pick").h(24).px(9).gap(5).items_center().rounded(12).cursor_pointer().text_size(12)
        .border_1().border_color(t.border).hover((s) => s.border_color(t.accent))
        .on_click(() => openOverlay({ mod: "devkit", kind: "popup", width: 380, height: 420, props: { view: "boardpicker", source: this.source } }))
        .child(str(this.result?.board?.name ?? this.result?.team?.name ?? (this.source === "jira" ? "Board" : "Team"))).child(svg(icon("chevron-down")).size(10).text_color(t.dim))))
      .when(Boolean(this.result?.note), (e) => e.child(div().text_size(11).text_color(t.dim).truncate().child(str(this.result.note))))
      .when(this.source === "agents", (e) => {
        const auto = autoSettings();
        const sw = (id, on, label, tip, patch) => div().id(id).h(24).px(9).flex().items_center().rounded(12).cursor_pointer().text_size(11.5).border_1()
          .border_color(on ? t.accent : t.border).bg(on ? t.accent + "22" : t.background).text_color(on ? t.foreground : t.muted).tooltip(tip)
          .on_click((_e, cx) => { setAuto(patch); cx.notify(); }).child(label);
        return e.child(div().w(1).h(16).bg(t.border))
          .child(sw("wk-auto-ci", auto.ci, auto.ci ? "Auto: CI failures → agent ✓" : "Auto: CI failures → agent", "Tell the agent on a branch when its PR's checks fail (sent once, when it isn't busy)", { ci: !auto.ci }))
          .child(sw("wk-auto-rv", auto.reviews, auto.reviews ? "Auto: reviews → agent ✓" : "Auto: reviews → agent", "Tell the agent on a branch about new review feedback on its PR", { reviews: !auto.reviews }));
      })
      .when(this.stale().length > 0, (e) => e.child(button("wk-cleanup", `Clean up ${this.stale().length} worktree${this.stale().length === 1 ? "" : "s"}`, () => this.cleanup(this.stale()), { glyph: "close" })))
      .child(div().flex_1())
      .child(div().text_size(11).text_color(t.dim).child(count === total ? `${total}` : `${count} of ${total}`))
      .child(h_flex().w(240).h(28).px(8).gap(6).items_center().rounded(7).border_1().border_color(this.typing ? t.accent : t.border).bg(t.background).cursor_text()
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .child(svg(icon("search")).size(12).text_color(t.dim)).child(Input.new(this.filter).flex_1().h_full().text_size(12).text_color(t.foreground)));
  }

  // openWork({ source, mode }) while this tab is already open.
  followRequest(cx) {
    const req = shared("devkit.work.request");
    if (!req || req.at <= this.requestAt) return;
    this.requestAt = req.at;
    // Called from render, where notify isn't allowed: apply it as a task.
    cx.spawn(async (cx) => {
      if (req.refresh) this.load(cx, true);
      if (req.mode) { this.mode = req.mode; this.save(); }
      if (req.source && req.source !== this.source) this.switchSource(req.source, cx);
      this.handle.focus();
      cx.notify();
    });
  }

  followPicker(cx) {
    for (const src of ["jira", "linear"]) {
      const at = shared(`devkit.board.${src}.picked`)?.at ?? 0;
      if (this.pickedAt?.[src] === undefined) { this.pickedAt = { ...(this.pickedAt ?? {}), [src]: at }; continue; }
      if (at > this.pickedAt[src]) { this.pickedAt[src] = at; if (this.source === src) cx.spawn(async (cx) => { this.result = null; this.load(cx); cx.notify(); }); }
    }
  }

  render(cx) {
    this.followRequest(cx);
    this.followPicker(cx);
    if (configVersion() !== this.cfgv) { const first = this.cfgv === undefined; this.cfgv = configVersion(); if (!first) cx.spawn(async (cx) => this.switchSource(this.source, cx)); }
    if (this.source === "agents" && this.view()) this.result = agentItems(this.view().id);
    const t = theme(), items = this.items(), total = this.result?.items.length ?? 0, item = this.selectedItem();
    const notReady = this.ready === false;
    return v_flex().id("work").size_full().min_h(0).bg(t.canvas).text_color(t.foreground).track_focus(this.handle)
      .on_key_down((e, cx) => this.key(e, cx))
      .on_mouse_down("left", () => { if (!this.typing) this.handle.focus(); })
      .child(this.toolbar(t))
      .child(this.viewbar(t, items.length, total))
      .child(h_flex().flex_1().min_h(0)
        .child(v_flex().flex_1().min_w(0).h_full()
          .when(notReady, (e) => e.child(empty(`${SOURCES.find((s) => s.id === this.source)?.label} isn't connected yet.`, button("wk-connect", "Set up", () => openSetup(), { primary: true, glyph: "settings" }))))
          .when(!notReady && Boolean(this.error), (e) => e.child(errorBox(this.error)))
          .when(!notReady && !this.error && !items.length, (e) => e.child(empty(this.result === null || this.loading ? "Loading…" : this.query || this.hasWork || this.onlyMine ? "Nothing matches." : "Nothing here.")))
          .when(!notReady && items.length > 0, (e) => e.child(this.mode === "board" ? this.board(items, t) : this.list(items, t))))
        .when(Boolean(item) && Boolean(this.drawerFor), (e) => e.child(this.drawerView(item, t))))
      .child(h_flex().h(24).flex_none().px(12).gap(12).items_center().border_t(1).border_color(t.border).bg(t.chrome).text_size(10.5).text_color(t.dim)
        .child("j/k move").child("↵ open").child("s start").child("g go to agent").child("o open").child(this.mode === "board" ? "h/l column · b list" : "b board")
        .child("/ filter").child("a only mine").child("n new").child("c comment").child("1-9 views").child("[ ] source").child(div().flex_1()).child(this.loading ? "refreshing…" : ""));
  }
}

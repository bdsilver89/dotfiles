// A board in its own tab: Jira (a board, its sprint, its columns) or Linear
// (a team's active cycle, columns by state). Cards open details, start work in
// a worktree, show the agent already on them, and move between columns.
// props: { source: "jira" | "linear" }.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, window, shared, setShared, notify, run, openOverlay } from "../lib/host.js";
import { location, repoInfo, openUrl, icon } from "../lib/ctx.js";
import { jiraBoards, jiraSprints, jiraBoard, jiraMoves, jiraMove, linearTeams, linearBoard, linearMoves, linearMove } from "../lib/boards.js";
import { linearReady, jiraReady } from "../lib/trackers.js";
import { startWork, slug } from "../lib/work.js";
import { workOn, goTo, workBadge, linkKey } from "../lib/links.js";
import { header, iconButton, segmented, button, pill, empty, errorBox, scrollArea, str, searchInput, newInput } from "../lib/ui.js";
import { openDetail } from "./prs.js";
import { openSetup } from "./setup.js";

export function openBoard(source = shared("devkit.board.source") ?? "jira") {
  run("tab.new", { name: "Board", mod: "devkit", props: { view: "board", source } });
}

const pick = (key) => shared(`devkit.board.${key}`);
const remember = (key, v) => setShared(`devkit.board.${key}`, v);

export default class Board {
  init(p, cx) {
    this.source = p.source === "linear" ? "linear" : "jira"; this.mine = false; this.selected = null; this.moves = null;
    this.query = ""; this.filter = newInput("Filter cards: key, title, assignee, type, status", this, "typing");
    this.filter.on("change", (_e, cx) => { this.query = this.filter.value().trim().toLowerCase(); cx.notify(); });
    this.pickedAt = shared(`devkit.board.${this.source}.picked`)?.at ?? 0;
    this.load(cx);
    cx.timer.every(60000, (cx) => { if (window()?.visible !== false) this.loadBoard(cx); });
  }

  // Boards (and Linear's viewer) for the source, then the remembered or first board.
  load(cx) {
    const source = this.source;
    this.boards = null; this.board = null; this.data = null; this.sprints = []; this.error = null; this.selected = null;
    cx.spawn(async (cx) => {
      try {
        if (!(await (source === "jira" ? jiraReady() : linearReady()).catch(() => false))) { this.notReady = true; return; }
        this.notReady = false;
        if (source === "jira") this.boards = await jiraBoards();
        else { const r = await linearTeams(); this.me = r.me; this.boards = r.teams; }
        if (this.source !== source) return;
        const want = pick(`${source}.board`), picked = pick(`${source}.picked`);
        // The remembered board may come from a search, beyond the first page of boards.
        await this.choose(this.boards.find((b) => b.id === want) ?? (picked?.id === want ? picked : null) ?? this.boards[0] ?? null, cx);
      } catch (e) { this.error = String(e?.message ?? e).slice(0, 400); }
      finally { cx.notify(); }
    });
  }

  async choose(board, cx) {
    this.board = board; this.data = null; this.selected = null; this.sprints = []; this.sprint = null;
    if (!board) return;
    remember(`${this.source}.board`, board.id);
    if (this.source === "jira") {
      this.sprints = await jiraSprints(board).catch(() => []);
      const want = pick(`jira.sprint.${board.id}`);
      this.sprint = this.sprints.find((s) => s.id === want) ?? this.sprints.find((s) => s.state === "active") ?? this.sprints[0] ?? null;
    }
    this.loadBoard(cx);
  }

  loadBoard(cx, force = false) {
    const board = this.board, source = this.source;
    if (!board || this.loading) return;
    this.loading = true;
    cx.spawn(async (cx) => {
      try {
        const data = source === "jira" ? await jiraBoard(board, this.sprint?.id, force) : await linearBoard(board, this.me, force);
        if (this.board === board) { this.data = data; this.error = null; }
      } catch (e) { this.error = String(e?.message ?? e).slice(0, 400); }
      finally { this.loading = false; cx.notify(); }
    });
  }

  select(card, cx) {
    this.selected = this.selected === card.key ? null : card.key; this.moves = null;
    if (this.selected && this.source === "jira") cx.spawn(async (cx) => { this.moves = await jiraMoves(card.key).catch(() => []); cx.notify(); });
    if (this.selected && this.source === "linear") this.moves = linearMoves(this.board).filter((m) => m.name !== card.status);
    cx.notify();
  }

  move(card, m, cx) {
    this.busy = true; cx.notify();
    cx.spawn(async (cx) => {
      try {
        if (this.source === "jira") await jiraMove(card.key, m.id); else await linearMove(card.uid, m.id);
        notify({ title: `${card.key} → ${m.to}`, level: "success", timeout: 2500 });
        this.selected = null; this.loadBoard(cx, true);
      } catch (e) { notify({ title: `Couldn't move ${card.key}`, body: String(e?.message ?? e).slice(0, 300), level: "error" }); }
      finally { this.busy = false; cx.notify(); }
    });
  }

  branchFor(card) { return card.branch ?? `${String(card.key).toLowerCase()}-${slug(card.title, 40)}`; }

  start(card, cx) {
    cx.spawn(async () => {
      const { cwd, on } = location(), repo = await repoInfo(cwd, on).catch(() => null);
      if (!repo) return notify({ title: "No repository here", body: "Open the board from a space in the repository to work in.", level: "warning" });
      const task = `Work on ${card.key}: "${card.title}" (${card.url}).${card.body ? ` Description: ${card.body.replace(/\s+/g, " ").slice(0, 1500)}` : ""} Plan the change, implement it with tests, and commit on this branch. Do not push.`;
      startWork({ repo, branch: this.branchFor(card), task, link: linkKey(this.source, card.key), name: `${card.key} ${card.title}`.slice(0, 40) });
    });
  }

  card(c, t) {
    const open = this.selected === c.key;
    const work = workOn({ key: linkKey(this.source, c.key), branch: this.branchFor(c) });
    return v_flex().id(`bd-${c.key}`).flex_none().mx(6).mb(6).p(9).gap(5).rounded(8).cursor_pointer()
      .bg(t.background).border_1().border_color(open ? t.accent : t.border).hover((s) => s.border_color(t.accent))
      .on_click((_e, cx) => this.select(c, cx))
      .child(h_flex().gap(6).items_center().text_size(10.5).text_color(t.dim)
        .child(div().font_semibold().child(str(c.key)))
        .when(Boolean(c.type), (e) => e.child(str(c.type)))
        .child(div().flex_1())
        .when(Boolean(c.priority), (e) => e.child(pill(c.priority, /high|urgent|highest|critical/i.test(c.priority) ? t.blocked : t.muted))))
      .child(div().text_size(12.5).child(str(c.title)))
      .child(h_flex().gap(6).items_center().text_size(11).text_color(c.mine ? t.accent : t.dim)
        .child(str(c.assignee ?? "Unassigned")).child(div().flex_1())
        .when(Boolean(work), (e) => e.child(workBadge(work))))
      .when(open, (e) => e
        .child(h_flex().pt(4).gap(5).flex_wrap()
          .when(Boolean(work), (e) => e.child(button(`bd-go-${c.key}`, work?.agent ? "Go to agent" : "Go to space", () => goTo(work), { glyph: "agent", primary: true })))
          .child(button(`bd-dt-${c.key}`, "Details", () => openDetail({ source: this.source, kind: "issue", key: c.key, uid: c.uid, title: c.title, url: c.url, body: c.body }), { glyph: "detail" }))
          .child(button(`bd-web-${c.key}`, "Open", () => openUrl(c.url), { glyph: "external" }))
          .when(!work, (e) => e.child(button(`bd-start-${c.key}`, "Start in worktree", (_e, cx) => this.start(c, cx), { glyph: "agent", primary: true }))))
        .child(h_flex().pt(2).gap(4).flex_wrap().items_center().text_size(11)
          .child(div().text_color(t.dim).child("Move to"))
          .children(this.moves === null ? [div().text_color(t.dim).child("…")]
            : this.moves.length ? this.moves.map((m) => div().id(`bd-mv-${c.key}-${m.id}`).px(7).h(20).flex().items_center().rounded(10).border_1().border_color(t.border)
              .cursor_pointer().text_color(t.muted).hover((s) => s.border_color(t.accent).text_color(t.foreground))
              .on_click((_e, cx) => { cx.stop_propagation(); if (!this.busy) this.move(c, m, cx); }).child(str(m.name)))
            : [div().text_color(t.dim).child("no transitions")])));
  }

  chips(id, items, current, label, onPick) {
    const t = theme();
    return h_flex().id(id).flex_none().px(12).py(4).gap(5).items_center().overflow_x_scroll().text_size(11.5)
      .child(div().flex_none().text_color(t.dim).child(label))
      .children(items.map((b) => {
        const on = b.id === current;
        return div().id(`${id}-${b.id}`).flex_none().px(8).h(22).flex().items_center().rounded(11).cursor_pointer()
          .border_1().border_color(on ? t.accent : t.border).bg(on ? t.accent + "22" : t.background).text_color(on ? t.foreground : t.muted)
          .hover((s) => s.border_color(t.accent)).on_click((_e, cx) => onPick(b, cx)).child(str(b.name));
      }));
  }

  // A board chosen in the picker popup (shared state) replaces this one.
  followPicker(cx) {
    const picked = pick(`${this.source}.picked`);
    if (!picked || picked.at <= this.pickedAt) return;
    this.pickedAt = picked.at;
    if (picked.id !== this.board?.id) cx.spawn(async (cx) => { await this.choose(picked, cx); cx.notify(); });
  }

  matches(card) {
    if (this.mine && !card.mine) return false;
    return !this.query || [card.key, card.title, card.assignee, card.type, card.status, card.priority].map(str).join(" ").toLowerCase().includes(this.query);
  }

  render(cx) {
    this.followPicker(cx);
    const t = theme(), cols = this.data?.columns ?? [];
    const visible = cols.map((c) => ({ ...c, cards: c.cards.filter((x) => this.matches(x)) }));
    const total = visible.reduce((n, c) => n + c.cards.length, 0), all = cols.reduce((n, c) => n + c.cards.length, 0);
    const sprintInfo = this.sprint ? `${this.sprint.state === "active" ? "Active" : "Next"}: ${this.sprint.name}` : this.board?.cycle ? `Cycle ${this.board.cycle.number}${this.board.cycle.name ? ` · ${this.board.cycle.name}` : ""}` : this.board ? (this.source === "linear" ? "No active cycle: open issues" : "No sprint: open and recently closed issues") : "";
    return v_flex().size_full().min_h(0).bg(t.canvas).text_color(t.foreground)
      .child(header(this.board ? `Board · ${this.board.name}` : "Board",
        div().text_size(11).text_color(t.dim).child(sprintInfo),
        div().id("bd-mine").px(8).h(22).flex().items_center().rounded(11).cursor_pointer().text_size(11).border_1()
          .border_color(this.mine ? t.accent : t.border).text_color(this.mine ? t.foreground : t.muted)
          .on_click((_e, cx) => { this.mine = !this.mine; cx.notify(); }).child("Only mine"),
        iconButton("bd-refresh", "refresh", "Refresh", (_e, cx) => this.loadBoard(cx, true), { busy: this.loading })))
      .child(div().w(360).child(segmented("bd-src", [{ id: "jira", label: "Jira" }, { id: "linear", label: "Linear" }], this.source,
        (s, cx) => { if (s !== this.source) { this.source = s; this.pickedAt = pick(`${s}.picked`)?.at ?? 0; setShared("devkit.board.source", s); this.load(cx); } })))
      .when(!this.notReady, (e) => e.child(h_flex().flex_none().px(12).pt(2).gap(8).items_center()
        .child(h_flex().id("bd-pick").flex_none().h(28).px(10).gap(6).items_center().rounded(7).cursor_pointer().border_1().border_color(t.border).bg(t.background)
          .hover((s) => s.border_color(t.accent)).text_size(12)
          .on_click(() => openOverlay({ mod: "devkit", kind: "popup", width: 380, height: 420, props: { view: "boardpicker", source: this.source } }))
          .child(div().text_color(t.dim).child(this.source === "jira" ? "Board" : "Team"))
          .child(div().max_w(260).truncate().font_semibold().child(str(this.board?.name ?? "Choose…")))
          .child(svg(icon("chevron-down")).size(11).text_color(t.dim)))
        .child(div().flex_1().child(searchInput(this.filter, this.typing).mx(0).mt(0)))))
      .when(this.sprints.length > 0, (e) => e.child(this.chips("bd-sprints", this.sprints.map((s) => ({ ...s, name: `${s.name}${s.state === "active" ? " (active)" : ""}` })), this.sprint?.id, "Sprint",
        (s, cx) => { this.sprint = this.sprints.find((x) => x.id === s.id); remember(`jira.sprint.${this.board.id}`, s.id); this.data = null; this.loadBoard(cx); cx.notify(); })))
      .when(Boolean(this.notReady), (e) => e.child(empty(`${this.source === "jira" ? "Jira" : "Linear"} isn't connected yet.`, button("bd-setup", "Set up", () => openSetup(), { primary: true, glyph: "settings" }))))
      .when(Boolean(this.error), (e) => e.child(errorBox(this.error)))
      .when(!this.notReady && !this.error && !cols.length, (e) => e.child(empty(this.boards === null || this.loading || (this.board && !this.data) ? "Loading board…" : "No boards found.")))
      .when(cols.length > 0, (e) => e.child(div().flex_1().min_h(0).child(h_flex().id("bd-cols").size_full().px(8).py(8).gap(8).items_start().overflow_x_scrollbar()
        .children(visible.map((c, i) => v_flex().w(272).flex_none().h_full().rounded(10).bg(t.surface).border_1().border_color(t.border)
          .child(h_flex().h(34).flex_none().px(10).gap(6).items_center().border_b(1).border_color(t.border)
            .child(div().text_size(12).font_semibold().truncate().child(str(c.name))).child(div().text_size(11).text_color(t.dim).child(String(c.cards.length))))
          .child(c.cards.length ? div().flex_1().min_h(0).pt(6).flex().flex_col().child(scrollArea(`bd-col-${i}`, c.cards.map((x) => this.card(x, t))))
            : div().p(12).text_size(11).text_color(t.dim).child(this.query || this.mine ? "No matches" : "Empty")))))))
      .when(cols.length > 0, (e) => e.child(div().flex_none().px(14).py(5).text_size(10.5).text_color(t.dim).border_t(1).border_color(t.border)
        .child(`${total === all ? total : `${total} of ${all}`} issue${all === 1 ? "" : "s"} · click a card for details, start work, or move it`)));
  }
}

// The board picker popup: recent boards first, then a search. Jira searches
// every board by name on the server (not just the first page); Linear filters
// your teams. Picking one records it and the board tab follows.
// props: { source: "jira" | "linear", overlay }.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, Input, InputState } from "gpui-base";
import { theme, props, closeOverlay, shared, setShared } from "../lib/host.js";
import { icon } from "../lib/ctx.js";
import { jiraBoards, linearTeams } from "../lib/boards.js";
import { jira } from "../lib/trackers.js";
import { scrollArea, str } from "../lib/ui.js";

export function pickBoard(source, board) {
  const recent = (shared(`devkit.board.recent.${source}`) ?? []).filter((b) => b.id !== board.id);
  setShared(`devkit.board.recent.${source}`, [{ id: board.id, name: board.name, type: board.type, project: board.project }, ...recent].slice(0, 8));
  setShared(`devkit.board.${source}.picked`, { ...board, at: Date.now() });
  setShared(`devkit.board.${source}.board`, board.id);
}

export default class BoardPicker {
  init(p, cx) {
    this.source = p.source === "linear" ? "linear" : "jira"; this.query = ""; this.results = null; this.all = []; this.gen = 0;
    this.input = InputState.new({ placeholder: this.source === "jira" ? "Search Jira boards by name" : "Filter teams" });
    this.input.on("change", (_e, cx) => { this.query = this.input.value().trim(); this.search(cx); });
    this.input.on("submit", (_e, cx) => { const first = this.list()[0]; if (first) this.choose(first); });
    this.input.focus();
    cx.spawn(async (cx) => {
      try { this.all = this.source === "jira" ? await jiraBoards() : (await linearTeams()).teams; }
      catch (e) { this.error = String(e?.message ?? e).slice(0, 200); }
      cx.notify();
    });
  }

  // Jira: ask the server after a short pause in typing; Linear: filter locally.
  search(cx) {
    const gen = ++this.gen, q = this.query;
    if (this.source !== "jira" || q.length < 2) { this.results = null; cx.notify(); return; }
    this.searching = true; cx.notify();
    cx.spawn(async (cx) => {
      await cx.sleep(300);
      if (gen !== this.gen) return;
      try {
        const r = await jira(`/rest/agile/1.0/board?maxResults=50&name=${encodeURIComponent(q)}`);
        if (gen === this.gen) this.results = (r.values ?? []).map((b) => ({ id: String(b.id), name: b.name, type: b.type, project: b.location?.projectKey ?? b.location?.displayName ?? "" }));
      } catch (e) { if (gen === this.gen) this.error = String(e?.message ?? e).slice(0, 200); }
      finally { if (gen === this.gen) { this.searching = false; cx.notify(); } }
    });
  }

  list() {
    const q = this.query.toLowerCase();
    if (this.results) return this.results;
    const local = this.all.filter((b) => !q || `${b.name} ${b.project ?? ""}`.toLowerCase().includes(q));
    if (q) return local;
    const recent = shared(`devkit.board.recent.${this.source}`) ?? [];
    const ids = new Set(recent.map((b) => b.id));
    return [...recent.map((b) => ({ ...b, recent: true })), ...local.filter((b) => !ids.has(b.id))];
  }

  choose(board) {
    pickBoard(this.source, board);
    closeOverlay(props().overlay);
  }

  render(_cx) {
    const t = theme(), list = this.list(), current = shared(`devkit.board.${this.source}.board`);
    return v_flex().size_full().min_h(0).bg(t.popover).text_color(t.foreground)
      .child(h_flex().m(8).h(30).px(8).gap(6).items_center().rounded(7).border_1().border_color(t.accent).bg(t.background)
        .child(svg(icon(this.searching ? "spinner" : "search")).size(13).text_color(t.dim).when(Boolean(this.searching), (e) => e.spin(900)))
        .child(Input.new(this.input).flex_1().h_full().text_size(12.5).text_color(t.foreground)))
      .when(Boolean(this.error), (e) => e.child(div().px(12).pb(6).text_size(11).text_color(t.blocked).child(str(this.error))))
      .child(scrollArea("bp-list", list.length ? list.map((b, i) => h_flex().id(`bp-${b.id}`).flex_none().mx(6).px(8).h(30).gap(8).items_center().rounded(6).cursor_pointer()
        .when(i === 0 && Boolean(this.query), (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover))
        .on_click(() => this.choose(b))
        .child(svg(icon(b.recent ? "refresh" : "columns")).size(12).flex_none().text_color(b.id === current ? t.accent : t.dim))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(b.id === current ? t.accent : t.foreground).child(str(b.name)))
        .child(div().text_size(10.5).text_color(t.dim).child(str([b.project, b.type].filter(Boolean).join(" · ")))))
        : [div().p(12).text_size(12).text_color(t.dim).child(this.searching ? "Searching…" : this.query ? "No matching boards" : "Loading boards…")]));
  }
}

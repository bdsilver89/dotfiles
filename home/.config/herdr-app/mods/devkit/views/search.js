// Project search in the side panel: ripgrep over the focused pane's repo (git
// grep where rg isn't installed), on its machine. Match case, whole word and
// regex toggles, an include glob, results grouped by file; a click opens the
// file at the line beside the focused pane.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, Input, v_virtual_list, Scrollbar } from "gpui-base";
import { theme, settings, shared, window } from "../lib/host.js";
import { location, locationKey, git, sh, icon } from "../lib/ctx.js";
import { openFile } from "../lib/open.js";
import { header, iconButton, newInput, empty, errorBox, str, ROW } from "../lib/ui.js";

const MAX = 2000;
const LINE = /^(.*?):(\d+):(\d+):(.*)$/;

// [{ path, line, col, text }] for `q` under `root`, and whether it stopped at MAX.
export async function grep(root, on, q, { matchCase, word, regex, glob }) {
  const rgArgs = ["--line-number", "--column", "--no-heading", "--color", "never", "--max-columns", "400", "--max-columns-preview",
    "--max-count", "200", "--hidden", "-g", "!.git/", matchCase ? "-s" : "-S", ...(word ? ["-w"] : []), ...(regex ? [] : ["-F"]), ...(glob ? ["-g", glob] : []), "--", q, "."];
  let r = await sh("rg", rgArgs, { cwd: root, on, timeout: 30000 });
  // rg: 0 found, 1 none, 2 an error (a bad regex). Anything else: no rg here.
  if (r.code !== 0 && r.code !== 1 && !(r.code === 2 && /regex|error parsing/i.test(r.err))) {
    r = await git(root, ["grep", "-n", "--column", "-I", "--untracked", ...(matchCase ? [] : ["-i"]), ...(word ? ["-w"] : []), regex ? "-E" : "-F", "-e", q, "--", ...(glob ? [glob] : [])], on, { timeout: 30000 });
    if (r.code === 1) return { hits: [], more: false };
  }
  if (r.code === 1) return { hits: [], more: false };
  if (!r.ok) throw new Error(r.err || "Search failed");
  const hits = [];
  for (const l of r.out.split("\n")) {
    const m = LINE.exec(l);
    if (!m) continue;
    hits.push({ path: m[1].replace(/^\.\//, "").replace(/\\/g, "/"), line: Number(m[2]), col: Number(m[3]), text: m[4] });
    if (hits.length >= MAX) return { hits, more: true };
  }
  return { hits, more: false };
}

// Where the match sits in a line: [start, end] for highlighting, or null.
function span(text, col, q, { matchCase, regex }) {
  const start = col - 1;
  if (!regex) return text.slice(start, start + q.length).toLowerCase() === q.toLowerCase() ? [start, start + q.length] : null;
  try {
    const re = new RegExp(q, matchCase ? "g" : "gi");
    re.lastIndex = start;
    const m = re.exec(text);
    return m && m.index === start && m[0].length ? [start, start + m[0].length] : null;
  } catch { return null; }
}

export default class Search {
  init(_p, cx) {
    this.key = null; this.root = null; this.on = null; this.hits = []; this.rows = []; this.folded = new Set();
    this.opts = { matchCase: false, word: false, regex: false, glob: "" };
    this.input = newInput("Search the project", this, "typing");
    this.input.on("change", (_e, cx) => this.schedule(cx));
    this.input.on("submit", (_e, cx) => this.run(cx));
    this.globInput = newInput("Files to include, e.g. src/**/*.ts or !*.test.*", this, "typingGlob");
    this.globInput.on("change", (_e, cx) => { this.opts.glob = this.globInput.value().trim(); this.schedule(cx); });
    this.gen = 0;
  }

  // Searches 300ms after the last keystroke.
  schedule(cx) {
    const gen = ++this.gen;
    cx.spawn(async (cx) => { await cx.sleep(300); if (gen === this.gen) this.run(cx); });
  }

  toggle(name, cx) { this.opts[name] = !this.opts[name]; this.run(cx); cx.notify(); }

  run(cx) {
    const q = this.input.value(), { cwd, on } = location(), gen = ++this.gen;
    this.key = locationKey();
    if (q.trim().length < 2 || !cwd) { this.hits = []; this.rows = []; this.error = null; this.searching = false; this.done = null; return cx.notify(); }
    this.searching = true; cx.notify();
    const opts = { ...this.opts };
    cx.spawn(async (cx) => {
      try {
        const top = await git(cwd, ["rev-parse", "--show-toplevel"], on);
        const root = top.ok ? top.out : cwd;
        const { hits, more } = await grep(root, on, q, opts);
        if (gen !== this.gen) return;
        this.root = root; this.on = on; this.hits = hits; this.more = more; this.error = null; this.done = { q, opts };
        this.folded = new Set(); this.build();
      } catch (e) { if (gen === this.gen) { this.error = String(e?.message ?? e).slice(0, 400); this.hits = []; this.rows = []; } }
      finally { if (gen === this.gen) { this.searching = false; cx.notify(); } }
    });
  }

  // Flat rows for the list: a file header, then its matches unless folded.
  build() {
    const rows = [];
    let cur = null;
    for (const h of this.hits) {
      if (h.path !== cur?.path) { cur = { kind: "file", path: h.path, count: 0, key: `f:${h.path}` }; rows.push(cur); }
      cur.count++;
      if (!this.folded.has(h.path)) rows.push({ kind: "hit", ...h, key: `h:${h.path}:${h.line}:${h.col}` });
    }
    this.rows = rows;
  }

  pick(key, cx) {
    const r = this.rows.find((x) => x.key === key);
    if (!r) return;
    if (r.kind === "file") { if (this.folded.has(r.path)) this.folded.delete(r.path); else this.folded.add(r.path); this.build(); return cx.notify(); }
    openFile({ path: `${this.root}/${r.path}`, on: this.on, line: r.line, root: this.root });
  }

  row(r, t, mono) {
    if (r.kind === "file") {
      const slash = r.path.lastIndexOf("/");
      return h_flex().id(r.key).h(ROW).px(8).gap(6).items_center().cursor_pointer().hover((s) => s.bg(t.hover))
        .child(svg(icon(this.folded.has(r.path) ? "chevron-right" : "chevron-down")).size(12).flex_none().text_color(t.dim))
        .child(svg(icon("file")).size(12).flex_none().text_color(t.muted))
        .child(div().flex_none().text_size(12).font_semibold().child(str(r.path.slice(slash + 1))))
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(str(r.path.slice(0, slash + 1))))
        .child(div().flex_none().px(6).rounded(8).bg(t.raised).text_size(10.5).text_color(t.muted).child(String(r.count)));
    }
    const text = r.text.replace(/\t/g, "  "), lead = text.length - text.trimStart().length;
    const at = span(r.text.replace(/\t/g, "  "), r.col + (r.text.slice(0, r.col - 1).split("\t").length - 1), this.done?.q ?? "", this.done?.opts ?? {});
    const from = Math.max(lead, at ? at[0] - 40 : lead);
    const pre = (from > lead ? "…" : "") + text.slice(from, at ? at[0] : undefined), hit = at ? text.slice(at[0], at[1]) : "", post = at ? text.slice(at[1]) : "";
    return h_flex().id(r.key).h(ROW).pl(26).pr(8).gap(8).items_center().cursor_pointer().hover((s) => s.bg(t.hover))
      .child(div().w(34).flex_none().text_right().text_size(11).text_color(t.dim).font_family(mono).child(String(r.line)))
      .child(h_flex().flex_1().min_w(0).overflow_hidden().whitespace_nowrap().text_size(11.5).font_family(mono).text_color(t.muted)
        .child(div().flex_none().child(str(pre)))
        .when(Boolean(hit), (e) => e.child(div().flex_none().rounded(2).bg(t.accent + "40").text_color(t.foreground).child(hit)))
        .child(div().flex_none().child(str(post))));
  }

  render(_cx) {
    const t = theme(), mono = settings().font_family ?? "JetBrains Mono";
    if (shared("devkit.search.focus") !== this.focusAt) { this.focusAt = shared("devkit.search.focus"); if (this.focusAt) this.input.focus(); }
    const files = this.rows.filter((r) => r.kind === "file").length;
    const toggle = (id, label, name, tip) => div().id(id).h(22).px(6).flex().items_center().rounded(5).text_size(11.5).font_family(mono).cursor_pointer()
      .tooltip(tip).bg(this.opts[name] ? t.accent + "30" : t.background).text_color(this.opts[name] ? t.foreground : t.muted)
      .border_1().border_color(this.opts[name] ? t.accent : t.border).hover((s) => s.text_color(t.foreground))
      .on_click((_e, cx) => this.toggle(name, cx)).child(label);
    const box = (state, focused, ph) => h_flex().flex_1().min_w(0).h(28).px(8).gap(6).items_center().rounded(7).border_1()
      .border_color(focused ? t.accent : t.border).bg(t.background).cursor_text().on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .child(svg(icon(ph)).size(13).text_color(t.dim)).child(Input.new(state).flex_1().h_full().text_size(12).text_color(t.foreground));
    return v_flex().size_full().min_h(0).text_color(t.foreground)
      .child(header("Search",
        this.done ? div().text_size(11).text_color(t.dim).child(`${this.hits.length}${this.more ? "+" : ""} in ${files} file${files === 1 ? "" : "s"}`) : null,
        iconButton("se-refresh", "refresh", "Search again", (_e, cx) => this.run(cx), { busy: this.searching })))
      .child(v_flex().flex_none().px(10).pt(8).pb(6).gap(6).border_b(1).border_color(t.border)
        .child(h_flex().gap(4).items_center().child(box(this.input, this.typing, "search"))
          .child(toggle("se-case", "Aa", "matchCase", "Match case")).child(toggle("se-word", "ab", "word", "Whole word")).child(toggle("se-re", ".*", "regex", "Regular expression")))
        .child(box(this.globInput, this.typingGlob, "files")))
      .when(Boolean(this.error), (e) => e.child(errorBox(this.error)))
      .when(!this.error && !this.rows.length, (e) => e.child(empty(this.searching ? "Searching…" : this.done ? "No matches" : "Type at least 2 characters. Runs ripgrep on the focused pane's repo, on its machine.")))
      .when(this.rows.length > 0, (e) => e.child(div().flex_1().min_h(0).relative().py(2)
        .child(v_virtual_list("se-list", this.rows.length, ROW, (i) => this.rows[i]?.key ?? String(i), (range) => this.rows.slice(range.start, range.end).map((r) => this.row(r, t, mono)))
          .size_full().on_item_click((key, cx) => this.pick(key, cx)))
        .child(Scrollbar.vertical("se-list").viewport_from_layout().absolute().inset_0())))
      .when(this.more, (e) => e.child(div().flex_none().px(12).py(4).border_t(1).border_color(t.border).text_size(11).text_color(t.dim).child(`Showing the first ${MAX} matches; narrow the search or the files.`)));
  }
}

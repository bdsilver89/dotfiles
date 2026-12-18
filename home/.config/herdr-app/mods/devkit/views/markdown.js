// A Markdown document as a pane: rendered (or raw), an outline that jumps to
// headings, links that open the next document in place, live reload while an
// agent edits it, and notes on selected passages sent to the agent working
// there (review a plan before it becomes code).
// props: { path?, on? }. Without a path it lists the repo's Markdown files.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, Input, Editor, Scrollbar, ScrollHandle, TextView } from "gpui-base";
import { theme, settings, readTextFile, watchFolder, window, run } from "../lib/host.js";
import { location, repoInfo, git, openUrl, icon } from "../lib/ctx.js";
import { sections, mdNotes, setMdNotes, locate, mdMessage, headingSlug, resolvePath } from "../lib/markdown.js";
import { deliverNotes, notesAgent } from "../lib/notes.js";
import { header, iconButton, button, newInput, empty, scrollArea, str, ROW } from "../lib/ui.js";
import { codeState, editFile, isMarkdown } from "./files.js";

const dirOf = (p) => p.replace(/[\\/][^\\/]*$/, "") || "/";
const baseOf = (p) => p.split(/[\\/]/).pop();

export default class MarkdownView {
  init(p, cx) {
    this.on = p.on ?? null; this.history = []; this.raw = false; this.outline = true;
    this.text = null; this.error = null; this.sel = null; this.docs = null;
    this.scroll = ScrollHandle.new();
    this.input = newInput("Note on the selection, or on the whole document…  (Enter to add)", this, "typing");
    this.input.on("submit", (_e, cx) => this.addNote(cx));
    this.open(p.path ?? null, cx, false);
    // Read again every 2s while shown: remote files have no watch, and a local
    // watch can miss a change (symlinked paths, atomic saves, Linux limits).
    // An unchanged file costs a read and nothing else.
    this.timer = cx.timer.every(2000, (cx) => { if (this.path && window()?.visible !== false) this.load(cx, true); });
  }

  close() { this.watch?.cancel(); this.code?.release(); this.scroll?.release(); }

  open(path, cx, push = true) {
    if (push && this.path) this.history.push(this.path);
    this.path = path; this.text = null; this.error = null; this.sel = null; this.repo = undefined;
    this.code?.release(); this.code = null; this.watch?.cancel(); this.watching = null;
    if (path) { this.load(cx); this.findRepo(dirOf(path), cx); }
    else this.listDocs(cx);
    cx.notify();
  }

  load(cx, quiet) {
    const path = this.path;
    cx.spawn(async (cx) => {
      const text = await readTextFile(path, { on: this.on }).catch(() => null);
      if (this.path !== path) return;
      if (text == null) { if (!quiet) { this.error = "Can't read this file."; cx.notify(); } return; }
      if (text === this.text) return;
      this.text = text; this.error = null; this.parts = sections(text);
      if (this.code) { this.code.release(); this.code = null; }
      if (this.raw) this.code = codeState(path, text);
      cx.notify();
      if (!this.on && this.watching !== path) this.watchFile(path, cx);
    });
  }

  // Local files also reload when anything in their folder changes (the watch
  // reports resolved paths, so don't match the file's own; load() skips no-ops).
  watchFile(path, cx) {
    this.watching = path;
    cx.spawn(async (cx) => {
      while (this.watching === path) {
        this.watch = watchFolder(dirOf(path));
        const changed = await this.watch.catch(() => null);
        if (this.watching !== path || changed === null) return;
        if (!changed.length) continue;
        await cx.sleep(400);
        this.load(cx, true);
      }
    });
  }

  findRepo(dir, cx) {
    cx.spawn(async (cx) => { this.repo = await repoInfo(dir, this.on).catch(() => null); cx.notify(); });
  }

  // No path: the Markdown files of the focused pane's repo, changed ones first.
  listDocs(cx) {
    const { cwd, on } = location();
    this.on = on;
    cx.spawn(async (cx) => {
      const repo = await repoInfo(cwd, on).catch(() => null);
      if (!repo) { this.docs = []; this.docsRoot = cwd; return cx.notify(); }
      const [files, status] = await Promise.all([
        git(repo.root, ["ls-files", "-co", "--exclude-standard", "--", "*.md", "*.markdown", "*.mdx"], on),
        git(repo.root, ["status", "--porcelain=v1", "--untracked-files=all", "--", "*.md", "*.markdown", "*.mdx"], on),
      ]);
      const changed = new Set(status.ok ? status.out.split("\n").map((l) => l.slice(3).trim()).filter(Boolean) : []);
      const list = files.ok ? files.out.split("\n").filter(Boolean) : [];
      const depth = (f) => f.split("/").length;
      this.docs = list.map((f) => ({ file: f, changed: changed.has(f) }))
        .sort((a, b) => b.changed - a.changed || depth(a.file) - depth(b.file) || a.file.localeCompare(b.file)).slice(0, 400);
      this.docsRoot = repo.root; this.repo = repo;
      cx.notify();
    });
  }

  toggleRaw(cx) {
    this.raw = !this.raw;
    if (this.raw && this.text != null && !this.code) this.code = codeState(this.path, this.text);
    cx.notify();
  }

  // Scrolls a section to the top: past the end first, so the smallest scroll
  // that reveals it lands it at the top.
  jump(index, cx) {
    const last = (this.parts?.length ?? 1) - 1;
    this.scroll.scroll_to_item(last);
    cx.spawn(async (cx) => { await cx.sleep(30); this.scroll.scroll_to_item(index); cx.notify(); });
    cx.notify();
  }

  link(url, cx) {
    if (/^(https?|mailto):/i.test(url)) return openUrl(url);
    const [target, anchor] = url.replace(/^file:\/\//, "").split("#");
    if (!target && anchor) {
      const i = this.parts.findIndex((s) => s.slug === headingSlug(decodeURIComponent(anchor)) || s.slug === anchor);
      if (i >= 0) this.jump(i, cx);
      return;
    }
    const path = resolvePath(dirOf(this.path), decodeURIComponent(target));
    if (isMarkdown(path)) this.open(path, cx);
    else run("pane.split", { direction: "down", mod: "devkit", props: { view: "file", path, on: this.on } });
  }

  // --- notes ---
  notes() { return this.path ? mdNotes(this.on, this.path) : []; }

  select(i, s, cx) {
    const part = this.parts[i];
    if (s?.range) { this.sel = { quote: this.text.slice(part.start + s.range.start, part.start + s.range.end), start: part.start + s.range.start, text: s.text }; cx.notify(); }
  }

  addNote(cx) {
    const text = this.input.value().trim();
    if (!text || !this.path) return;
    setMdNotes(this.on, this.path, [...this.notes(), { at: Date.now(), quote: this.sel?.quote ?? null, start: this.sel?.start ?? 0, text }]);
    this.input.set_value(""); this.sel = null;
    cx.notify();
  }

  removeNote(at, cx) { setMdNotes(this.on, this.path, this.notes().filter((n) => n.at !== at)); cx.notify(); }

  send(cx) {
    const notes = this.notes();
    if (!notes.length || this.sending) return;
    const repo = this.repo ?? { root: dirOf(this.path), on: this.on, branch: null };
    const shown = this.repo ? this.path.slice(this.repo.root.length + 1) : this.path;
    this.sending = true; cx.notify();
    cx.spawn(async (cx) => {
      try { if (await deliverNotes(repo, mdMessage(shown, this.text ?? "", notes), notes.length, `review ${baseOf(this.path)}`)) setMdNotes(this.on, this.path, []); }
      finally { this.sending = false; cx.notify(); }
    });
  }

  // --- drawing ---
  docList(t) {
    if (this.docs === null) return div().p(14).text_size(12).text_color(t.dim).child("Finding Markdown files…");
    if (!this.docs.length) return empty(this.docsRoot ? "No Markdown files in this repository." : "Focus a terminal in a repository to list its documents.");
    return scrollArea("md-docs", this.docs.map((d, i) => h_flex().id(`md-doc-${i}`).h(ROW).px(12).gap(8).items_center().cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => this.open(`${this.docsRoot}/${d.file}`, cx))
      .child(svg(icon("file")).size(13).text_color(d.changed ? t.working : t.muted))
      .child(div().flex_1().min_w(0).truncate().text_size(12).child(str(d.file)))
      .when(d.changed, (e) => e.child(div().text_size(10.5).text_color(t.working).child("changed")))));
  }

  outlineColumn(t) {
    const heads = this.parts.map((s, i) => ({ ...s, i })).filter((s) => s.level > 0 && s.level <= 4);
    return v_flex().w(210).flex_none().min_h(0).border_r(1).border_color(t.border).bg(t.chrome)
      .child(div().px(12).pt(10).pb(6).flex_none().text_size(10.5).font_semibold().text_color(t.dim).child("OUTLINE"))
      .child(scrollArea("md-outline", heads.map((s) => div().id(`md-h-${s.i}`).pl(10 + (s.level - 1) * 12).pr(10).py(3).cursor_pointer()
        .text_size(s.level === 1 ? 12 : 11.5).text_color(s.level <= 2 ? t.foreground : t.muted).truncate().hover((e) => e.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => this.jump(s.i, cx)).child(str(s.title.replace(/[`*_]/g, ""))))));
  }

  document(t, notes) {
    const marks = notes.map((n) => locate(this.text, n)).filter(Boolean);
    const sel = this.sel ? { start: this.sel.start, end: this.sel.start + this.sel.quote.length } : null;
    const paint = (view, part, range, color) => {
      const s = Math.max(range.start, part.start), e = Math.min(range.end, part.end);
      return s < e ? view.highlight_range(s - part.start, e - part.start, color) : view;
    };
    const body = this.parts.map((part, i) => {
      let view = TextView.markdown(`md-s-${i}`, this.text.slice(part.start, part.end)).selectable(true)
        .on_selection_change((s, cx) => this.select(i, s, cx)).on_link_click((url, cx) => this.link(url, cx));
      for (const m of marks) view = paint(view, part, m, t.working + "40");
      if (sel) view = paint(view, part, sel, t.accent + "40");
      return div().w_full().max_w(860).px(28).pt(i ? 2 : 18).pb(i === this.parts.length - 1 ? 40 : 2).text_size(13.5).text_color(t.foreground).child(view);
    });
    return div().flex_1().min_w(0).min_h(0).relative()
      .child(v_flex().id("md-doc").absolute().inset_0().overflow_y_scroll().track_scroll(this.scroll).children(body))
      .child(Scrollbar.vertical("md-doc").absolute().inset_0());
  }

  notesBar(t, notes) {
    const agent = notesAgent(this.repo);
    const sendLabel = this.sending ? "Sending…" : agent ? `Send ${notes.length} to ${agent.program?.name ?? "agent"}` : `Start agent with ${notes.length}`;
    return v_flex().flex_none().border_t(1).border_color(t.border).bg(t.chrome)
      .when(notes.length > 0, (e) => e.child(v_flex().max_h(150).px(10).pt(8).gap(4).overflow_y_scroll().id("md-notes")
        .children(notes.map((n, i) => {
          const gone = n.quote && !locate(this.text ?? "", n);
          return h_flex().gap(8).items_start().text_size(11.5)
            .child(div().flex_none().w(16).text_color(t.dim).child(`${i + 1}.`))
            .child(v_flex().flex_1().min_w(0).gap(1)
              .child(div().child(str(n.text)))
              .when(Boolean(n.quote), (e) => e.child(div().truncate().text_size(10.5).text_color(gone ? t.blocked : t.dim)
                .child(`${gone ? "changed · " : ""}“${str(n.quote).replace(/\s+/g, " ").slice(0, 140)}”`))))
            .child(iconButton(`md-rm-${n.at}`, "x", "Remove note", (_e, cx) => this.removeNote(n.at, cx)));
        }))))
      .when(Boolean(this.sel), (e) => e.child(h_flex().px(10).pt(8).gap(6).items_center().text_size(11).text_color(t.muted)
        .child(svg(icon("note")).size(12).text_color(t.accent))
        .child(div().flex_1().min_w(0).truncate().child(`On “${str(this.sel.text).replace(/\s+/g, " ").slice(0, 160)}”`))
        .child(iconButton("md-sel-x", "x", "Note on the whole document instead", (_e, cx) => { this.sel = null; cx.notify(); }))))
      .child(h_flex().p(8).gap(6)
        .child(div().flex_1().min_w(0).h(28).px(8).flex().items_center().rounded(6).border_1().border_color(this.typing ? t.accent : t.border).bg(t.background).cursor_text()
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(Input.new(this.input).h_full().w_full().text_size(12).text_color(t.foreground)))
        .child(button("md-add", "Add note", (_e, cx) => this.addNote(cx), { glyph: "note" }))
        .when(notes.length > 0, (e) => e.child(button("md-send", sendLabel, (_e, cx) => this.send(cx), { primary: true, glyph: "agent", disabled: this.sending }))));
  }

  render(_cx) {
    const t = theme();
    if (!this.path) {
      return v_flex().size_full().min_h(0).bg(t.background).text_color(t.foreground)
        .child(header("Documents", iconButton("md-docs-refresh", "refresh", "Refresh", (_e, cx) => { this.docs = null; this.listDocs(cx); })))
        .child(this.docList(t));
    }
    const notes = this.notes(), heads = this.parts?.filter((s) => s.level > 0).length ?? 0;
    const where = this.repo ? this.path.slice(this.repo.root.length + 1) : this.path;
    return v_flex().size_full().min_h(0).bg(t.background).text_color(t.foreground)
      .child(header(baseOf(this.path),
        div().min_w(0).truncate().text_size(11).text_color(t.dim).child(str(dirOf(where) === where ? "" : dirOf(where))),
        this.history.length ? iconButton("md-back", "arrow-left", "Back", (_e, cx) => this.open(this.history.pop(), cx, false)) : null,
        iconButton("md-index", "book", "All documents", (_e, cx) => this.open(null, cx)),
        heads > 1 ? iconButton("md-outline-t", "outline", "Outline", (_e, cx) => { this.outline = !this.outline; cx.notify(); }, { active: this.outline && !this.raw }) : null,
        iconButton("md-raw", this.raw ? "detail" : "file", this.raw ? "Rendered" : "Source", (_e, cx) => this.toggleRaw(cx)),
        iconButton("md-edit", "edit", "Edit in a split", () => editFile(this.path, dirOf(this.path))),
        iconButton("md-reload", "refresh", "Reload", (_e, cx) => { this.text = null; this.load(cx); })))
      .child(this.text == null
        ? div().flex_1().p(14).text_size(12).text_color(this.error ? t.blocked : t.dim).child(this.error ?? "Loading…")
        : this.raw
          ? Editor.new(this.code).font_family(settings().font_family).text_size(settings().font_size).flex_1().min_h(0)
          : h_flex().flex_1().min_h(0).items_stretch()
            .when(this.outline && heads > 1, (e) => e.child(this.outlineColumn(t)))
            .child(this.document(t, notes)))
      .when(this.text != null, (e) => e.child(this.notesBar(t, notes)));
  }
}

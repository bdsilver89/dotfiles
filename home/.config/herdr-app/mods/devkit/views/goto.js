// Go to file: any file of the focused pane's repo by a few letters of its path.
// Words match in any order (`gp main` finds git-panel/main.js); `:12` opens at
// a line. With nothing typed, recently opened files come first. Enter opens it
// beside the focused pane (Markdown in the document viewer); Cmd/Ctrl+Enter
// opens it in the editor. props: { overlay }.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, Input, InputState, ScrollHandle } from "gpui-base";
import { theme, props, closeOverlay, openOverlay, window } from "../lib/host.js";
import { location, git, sh, cached, icon } from "../lib/ctx.js";
import { parseQuery, rank } from "../lib/fuzzy.js";
import { openFile, recentFiles, rememberFile } from "../lib/open.js";
import { editFile } from "./files.js";
import { str } from "../lib/ui.js";

export function openGoto() {
  openOverlay({ mod: "devkit", kind: "dialog", width: 640, height: 0.6, props: { view: "goto" } });
}

// Files under the repo (or folder) at `cwd`: { root, files } with paths relative to root.
export function projectFiles(cwd, on) {
  return cached(`files:${on}:${cwd}`, 20000, async () => {
    const top = await git(cwd, ["rev-parse", "--show-toplevel"], on);
    const root = top.ok ? top.out : cwd;
    let list = top.ok ? await git(root, ["ls-files", "-z", "-co", "--exclude-standard"], on, { timeout: 60000 }) : null;
    if (!list?.ok) list = await sh("rg", ["--files", "--null"], { cwd: root, on, timeout: 60000 });
    const files = list.ok ? list.out.split(/\0|\r?\n/).filter(Boolean).map((p) => p.replace(/\\/g, "/")).slice(0, 200000) : [];
    return { root, files, error: list.ok ? null : list.err };
  });
}

export default class Goto {
  init(_p, cx) {
    const { cwd, on } = location();
    this.on = on; this.root = null; this.files = []; this.matches = []; this.at = 0; this.query = "";
    this.scroll = ScrollHandle.new();
    this.input = InputState.new({ placeholder: "Go to file…  (words in any order, :line)" });
    this.input.on("change", (_e, cx) => { this.query = this.input.value(); this.filter(); cx.notify(); });
    this.input.on("submit", (_e, cx) => this.open(this.matches[this.at], false));
    this.input.focus();
    this.handle = cx.focus_handle();
    if (!cwd) { this.error = "Focus a terminal in a project first."; return; }
    cx.spawn(async (cx) => {
      const r = await projectFiles(cwd, on).catch((e) => ({ files: [], error: String(e?.message ?? e) }));
      this.root = r.root; this.files = r.files; this.fileSet = new Set(r.files); this.error = r.files.length ? null : r.error ?? "No files here.";
      this.filter(); cx.notify();
    });
  }

  close() { this.scroll?.release(); }

  filter() {
    const { words } = parseQuery(this.query);
    if (!words.length) {
      const recent = this.root ? recentFiles(this.root, this.on).filter((p) => this.fileSet?.has(p)) : [];
      const seen = new Set(recent);
      this.matches = [...recent.map((path) => ({ path, recent: true })), ...this.files.filter((p) => !seen.has(p)).slice(0, 200).map((path) => ({ path }))];
    } else this.matches = rank(this.files, words);
    this.at = 0;
  }

  open(m, inEditor) {
    if (!m || !this.root) return;
    const path = `${this.root}/${m.path}`, { line } = parseQuery(this.query);
    closeOverlay(props().overlay);
    if (inEditor) { rememberFile(this.root, this.on, m.path); editFile(path, this.root); }
    else openFile({ path, on: this.on, line, root: this.root });
  }

  move(by, cx) {
    if (!this.matches.length) return;
    this.at = (this.at + by + this.matches.length) % this.matches.length;
    this.scroll.scroll_to_item(this.at);
    cx.notify();
  }

  render(_cx) {
    const t = theme(), mac = window()?.platform === "macos";
    return v_flex().id("goto").size_full().min_h(0).bg(t.popover).text_color(t.foreground).track_focus(this.handle)
      .on_key_down((e, cx) => {
        const k = e.key, mod = mac ? e.modifiers?.platform : e.modifiers?.control;
        if (k === "escape") closeOverlay(props().overlay);
        else if (k === "down" || (k === "n" && e.modifiers?.control)) this.move(1, cx);
        else if (k === "up" || (k === "p" && e.modifiers?.control)) this.move(-1, cx);
        else if (k === "enter" && mod) this.open(this.matches[this.at], true);
        else return;
        cx.stop_propagation();
      })
      .child(h_flex().m(10).h(36).flex_none().px(10).gap(8).items_center().rounded(9).border_1().border_color(t.accent).bg(t.background)
        .child(svg(icon("search")).size(15).text_color(t.dim))
        .child(Input.new(this.input).flex_1().h_full().text_size(13).text_color(t.foreground))
        .child(div().text_size(11).text_color(t.dim).child(this.root ? `${this.matches.length >= 200 ? "200+" : this.matches.length} of ${this.files.length}` : "…")))
      .child(div().flex_1().min_h(0).relative()
        .child(v_flex().id("goto-list").absolute().inset_0().overflow_y_scroll().track_scroll(this.scroll).px(6).pb(6)
          .children(this.matches.length ? this.matches.map((m, i) => {
            const slash = m.path.lastIndexOf("/"), dir = m.path.slice(0, slash + 1), base = m.path.slice(slash + 1), on = i === this.at;
            return h_flex().id(`goto-${i}`).h(28).flex_none().px(8).gap(8).items_center().rounded(6).cursor_pointer()
              .bg(on ? t.selected : t.popover).hover((s) => s.bg(on ? t.selected : t.hover))
              .on_click((_e, _cx) => this.open(m, false))
              .child(svg(icon(m.recent ? "refresh" : "file")).size(13).flex_none().text_color(m.recent ? t.accent : t.dim))
              .child(div().flex_none().text_size(12.5).child(str(base)))
              .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(str(dir)));
          }) : [div().p(14).text_size(12).text_color(t.dim).child(this.error ?? (this.root ? "No matching files" : "Listing files…"))])))
      .child(h_flex().h(30).flex_none().px(14).gap(14).items_center().border_t(1).border_color(t.border).text_size(11).text_color(t.dim)
        .child("↑↓ to move").child("Enter to open beside").child(`${mac ? "⌘" : "Ctrl+"}Enter in the editor`).child("Esc to close"));
  }
}

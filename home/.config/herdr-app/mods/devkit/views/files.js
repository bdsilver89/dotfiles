// File tree for the focused pane's repo: respects .gitignore (git ls-files),
// marks changed files and the folders holding them, filters by path, drags
// paths into terminals, previews in place and opens in a pane or the editor.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, v_virtual_list, Scrollbar, Editor, EditorState } from "gpui-base";
import { theme, settings, readTextFile, watchFolder, window, run } from "../lib/host.js";
import { location, locationKey, sh, git, icon, config, openTerminal, isWindows, ps } from "../lib/ctx.js";
import { header, iconButton, searchInput, newInput, empty, ROW, markdown, scrollArea, str } from "../lib/ui.js";

const LIMIT = 50000;
export const LANG = { js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "javascript", ts: "typescript", tsx: "tsx", py: "python", rs: "rust",
  go: "go", rb: "ruby", sh: "bash", bash: "bash", zsh: "bash", md: "markdown", json: "json", jsonc: "json", toml: "toml", yml: "yaml", yaml: "yaml",
  c: "c", h: "c", cc: "cpp", cpp: "cpp", cxx: "cpp", hpp: "cpp", hh: "cpp", java: "java", kt: "kotlin", lua: "lua", css: "css", html: "html", tf: "hcl", hcl: "hcl", cmake: "cmake" };

export function codeState(path, text) {
  const t = theme(), ext = path.includes(".") ? path.split(".").pop().toLowerCase() : "txt";
  return EditorState.new({ language: LANG[ext] ?? ext, readonly: true, value: text.length > 400000 ? text.slice(0, 400000) + "\n… (truncated)" : text,
    syntax: { keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6 } });
}

export const isMarkdown = (path) => /\.(md|markdown|mdx)$/i.test(path ?? "");

// A rendered Markdown preview that scrolls, or the code view when `source`.
export function preview(id, path, text, code, source) {
  if (isMarkdown(path) && !source && text != null) return scrollArea(id, [div().px(16).py(12).child(markdown(`${id}-md`, text, { size: 13 }))]);
  return code ? Editor.new(code).font_family(settings().font_family).text_size(settings().font_size).flex_1().min_h(0) : null;
}

export async function editFile(path, folder) {
  const cfg = await config();
  openTerminal([...(cfg.editor ?? ["nvim"]), path], folder);
}

export default class Files {
  init(_p, cx) {
    this.key = null; this.root = null; this.on = null; this.tree = new Map(); this.marks = new Map(); this.dirMarks = new Map();
    this.open = new Set(); this.sorted = new Map(); this.paths = []; this.file = null; this.code = null; this.loading = false;
    this.query = ""; this.input = newInput("Filter files", this, "typing");
    this.input.on("change", (_e, cx) => { this.query = this.input.value().trim().toLowerCase(); this.matches = null; cx.notify(); });
    cx.timer.every(15000, (cx) => { if (window()?.visible !== false && (this.on || !this.watching)) this.load(cx); });
  }

  close() { this.watch?.cancel(); this.code?.release(); }

  load(cx) {
    const key = locationKey(), { cwd, on } = location();
    if (key !== this.key) {
      this.key = key; this.root = null; this.tree = new Map(); this.paths = []; this.open = new Set(); this.file = null;
      this.code?.release(); this.code = null; this.watch?.cancel(); this.watching = false;
    }
    if (!cwd || this.loading === key) return;
    this.loading = key;
    cx.spawn(async (cx) => {
      try {
        const top = await git(cwd, ["rev-parse", "--show-toplevel"], on);
        const root = top.ok ? top.out : cwd;
        const list = top.ok
          ? await git(root, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], on, { timeout: 60000 })
          : isWindows() && !on
            ? await ps("Get-ChildItem -Recurse -File -Depth 5 -Name -ErrorAction SilentlyContinue | Where-Object { $_ -notmatch '(^|\\\\)(\\.git|node_modules|target|\\.venv)(\\\\|$)' } | Select-Object -First 20000", [], { cwd: root })
            : await sh("sh", ["-c", "find . -maxdepth 6 \\( -name .git -o -name node_modules -o -name target -o -name .venv \\) -prune -o -type f -print | head -n 20000 | sed 's|^\\./||' | tr '\\n' '\\0'"], { cwd: root, on });
        const status = top.ok ? await git(root, ["status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"], on) : null;
        if (this.key !== key) return;
        this.root = root; this.on = on; this.isGit = top.ok;
        this.build(list.out.split(/\0|\r?\n/).filter(Boolean).map((p) => p.replace(/\\/g, "/")).slice(0, LIMIT), status?.ok ? status.out : "");
        if (!on && !this.watching) this.watchRoot(root, key, cx);
      } finally { if (this.loading === key) this.loading = false; cx.notify(); }
    });
  }

  // A local folder watch refreshes at most every 1.5s while agents write.
  watchRoot(root, key, cx) {
    this.watching = true;
    cx.spawn(async (cx) => {
      try {
        while (this.key === key) {
          this.watch = watchFolder(root);
          const changed = await this.watch;
          if (this.key !== key || !changed.length) continue;
          await cx.sleep(1500);
          if (changed.every((p) => p.includes("/.git/"))) continue;
          this.load(cx);
        }
      } catch { this.watching = false; }
    });
  }

  build(paths, status) {
    const tree = new Map([["", new Map()]]);
    for (const path of paths) {
      const parts = path.split("/");
      let prefix = "";
      for (let i = 0; i < parts.length; i++) {
        const dir = i < parts.length - 1, next = prefix ? `${prefix}/${parts[i]}` : parts[i];
        let kids = tree.get(prefix);
        if (!kids) tree.set(prefix, kids = new Map());
        if (!kids.has(parts[i]) || dir) kids.set(parts[i], dir);
        if (dir && !tree.has(next)) tree.set(next, new Map());
        prefix = next;
      }
    }
    const marks = new Map(), dirMarks = new Map();
    for (const entry of status.split("\0").filter(Boolean)) {
      const xy = entry.slice(0, 2), path = entry.slice(3).replace(/\/$/, "");
      const m = xy.includes("U") ? "U" : xy === "??" || xy.includes("A") ? "A" : xy.includes("D") ? "D" : "M";
      marks.set(path, m);
      const parts = path.split("/");
      for (let i = 1; i < parts.length; i++) { const d = parts.slice(0, i).join("/"); if (!dirMarks.has(d) || m === "U") dirMarks.set(d, m); }
    }
    this.tree = tree; this.marks = marks; this.dirMarks = dirMarks; this.sorted = new Map(); this.paths = paths; this.matches = null;
  }

  children(prefix) {
    let s = this.sorted.get(prefix);
    if (!s) {
      s = [...(this.tree.get(prefix) ?? new Map())].map(([name, dir]) => ({ name, dir }))
        .sort((a, b) => (b.dir - a.dir) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
      this.sorted.set(prefix, s);
    }
    return s;
  }

  // Visible rows: { path, name, dir, depth }.
  rows() {
    if (this.query) {
      if (!this.matches) {
        const q = this.query, scored = [];
        for (const p of this.paths) {
          const lower = p.toLowerCase(), base = lower.slice(lower.lastIndexOf("/") + 1);
          let score = base.includes(q) ? 0 : lower.includes(q) ? 1 : -1;
          if (score < 0) { let i = 0; for (const ch of lower) if (ch === q[i]) i++; if (i === q.length) score = 2; }
          if (score >= 0) scored.push([score, p.length, p]);
          if (scored.length > 2000) break;
        }
        this.matches = scored.sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 300).map(([, , p]) => ({ path: p, name: p, dir: false, depth: 0 }));
      }
      return this.matches;
    }
    const out = [];
    const walk = (prefix, depth) => {
      for (const e of this.children(prefix)) {
        const path = prefix ? `${prefix}/${e.name}` : e.name;
        out.push({ path, name: e.name, dir: e.dir, depth });
        if (e.dir && this.open.has(path) && out.length < 20000) walk(path, depth + 1);
      }
    };
    walk("", 0);
    return out;
  }

  toggle(path, cx) { if (this.open.has(path)) this.open.delete(path); else this.open.add(path); cx.notify(); }

  show(path, cx) {
    this.code?.release(); this.code = null; this.text = null; this.file = path; this.fileError = null;
    if (!path) return cx.notify();
    const root = this.root, on = this.on;
    cx.spawn(async (cx) => {
      const text = await readTextFile(`${root}/${path}`, { on }).catch(() => null);
      if (this.file !== path) return;
      if (text === null) this.fileError = "Cannot preview this file (missing, too large or unreadable)";
      else if (text.includes("\0")) this.fileError = "Binary file";
      else { this.text = text; this.code = codeState(path, text); }
      cx.notify();
    });
    cx.notify();
  }

  row(r, t) {
    const mark = r.dir ? this.dirMarks.get(r.path) : this.marks.get(r.path);
    const markColor = mark === "A" ? t.ansi2 : mark === "D" || mark === "U" ? t.ansi1 : t.ansi3;
    const slash = r.name.lastIndexOf("/");
    // Virtual-list rows can't carry handlers; clicks arrive through on_item_click.
    return h_flex().h(ROW).w_full().flex_none().pl(8 + r.depth * 14).pr(10).gap(6).items_center().cursor_pointer().text_size(12.5)
      .hover((s) => s.bg(t.hover))
      .child(r.dir ? svg(icon(this.open.has(r.path) ? "chevron-down" : "chevron-right")).size(11).flex_none().text_color(t.dim) : div().w(11).flex_none())
      .child(svg(icon(r.dir ? "folder" : "file")).size(14).flex_none().text_color(r.dir ? t.accent : t.muted))
      .child(slash >= 0
        ? h_flex().flex_1().min_w(0).child(div().flex_none().max_w(200).truncate().text_color(t.dim).child(r.name.slice(0, slash + 1))).child(div().truncate().child(r.name.slice(slash + 1)))
        : div().flex_1().min_w(0).truncate().text_color(mark ? markColor : t.foreground).child(r.name))
      .when(Boolean(mark), (e) => e.child(r.dir ? div().size(6).rounded(3).bg(markColor) : div().text_size(10.5).text_color(markColor).child(str(mark))));
  }

  render(cx) {
    if (locationKey() !== this.key) this.load(cx);
    const t = theme();
    if (this.file) {
      const abs = `${this.root}/${this.file}`, folder = this.root;
      return v_flex().size_full().min_h(0).text_color(t.foreground)
        .child(header(this.file.split("/").pop(),
          iconButton("fv-back", "arrow-left", "Back to tree", (_e, cx) => this.show(null, cx)),
          iconButton("fv-pane", "split", isMarkdown(this.file) ? "Open in the document viewer" : "Open in a pane",
            () => run("pane.split", { direction: "right", mod: "devkit", props: { view: isMarkdown(this.file) ? "markdown" : "file", path: abs, on: this.on } })),
          isMarkdown(this.file) ? iconButton("fv-md", this.source ? "detail" : "file", this.source ? "Rendered" : "Source", (_e, cx) => { this.source = !this.source; cx.notify(); }) : null,
          iconButton("fv-edit", "edit", "Edit in a split", () => editFile(abs, folder))))
        .child(div().px(12).py(4).flex_none().text_size(11).text_color(t.dim).truncate().child(str(this.file)))
        .child(preview("fv-preview", this.file, this.text, this.code, this.source)
          ?? div().p(12).text_size(12).text_color(t.dim).child(this.fileError ?? "Loading…"));
    }
    const rows = this.root ? this.rows() : [];
    const changed = this.marks.size;
    return v_flex().size_full().min_h(0).text_color(t.foreground)
      .child(header(this.root ? this.root.split("/").pop() : "Files",
        changed ? div().text_size(11).text_color(t.dim).child(`${changed} changed`) : null,
        iconButton("files-collapse", "collapse", "Collapse all", (_e, cx) => { this.open.clear(); cx.notify(); }),
        iconButton("files-refresh", "refresh", "Refresh", (_e, cx) => this.load(cx), { busy: this.loading })))
      .child(searchInput(this.input, this.typing))
      .child(rows.length
        ? div().flex_1().min_h(0).mt(4).child(div().size_full().relative()
          .child(v_virtual_list("files-list", rows.length, ROW, (i) => rows[i]?.path ?? String(i), (range) => rows.slice(range.start, range.end).map((r) => this.row(r, t))).size_full()
            .on_item_click((path, cx) => { const r = rows.find((x) => x.path === path); if (r) (r.dir ? this.toggle(path, cx) : this.show(path, cx)); }))
          .child(Scrollbar.vertical("files-list").viewport_from_layout().absolute().inset_0()))
        : empty(this.loading ? "Loading files…" : this.query ? "No matching files" : this.root ? "No files" : "No folder"));
  }
}

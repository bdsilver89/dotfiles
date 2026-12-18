// A read-only file as a pane: props { path, on, line? }; a line is selected and scrolled to.
import { div } from "gpui-kit";
import { v_flex, Editor } from "gpui-base";
import { theme, settings, readTextFile } from "../lib/host.js";
import { header, iconButton } from "../lib/ui.js";
import { codeState, editFile, isMarkdown, preview } from "./files.js";

export default class FileView {
  init(p, cx) { this.p = p; this.load(cx); }
  close() { this.code?.release(); }

  load(cx) {
    cx.spawn(async (cx) => {
      const text = await readTextFile(this.p.path, { on: this.p.on }).catch(() => null);
      this.code?.release(); this.code = null;
      if (text === null) this.error = "Cannot read this file";
      else if (text.includes("\0")) this.error = "Binary file";
      else {
        this.error = null; this.text = text; this.code = codeState(this.p.path, text);
        if (this.p.line > 0 && !isMarkdown(this.p.path)) {
          const lines = text.split("\n"), n = Math.min(this.p.line, lines.length) - 1;
          const start = lines.slice(0, n).reduce((a, l) => a + l.length + 1, 0);
          this.code.set_selected_range({ start, end: start + lines[n].length });
        }
      }
      cx.notify();
    });
  }

  render(_cx) {
    const t = theme(), path = this.p.path ?? "";
    return v_flex().size_full().min_h(0).bg(t.background).text_color(t.foreground)
      .child(header(this.p.line > 0 ? `${path.split("/").pop()}:${this.p.line}` : path.split("/").pop(),
        isMarkdown(path) ? iconButton("fp-md", this.source ? "detail" : "file", this.source ? "Rendered" : "Source", (_e, cx) => { this.source = !this.source; cx.notify(); }) : null,
        iconButton("fp-edit", "edit", "Edit in a split", () => editFile(path, path.replace(/\/[^/]*$/, ""))),
        iconButton("fp-refresh", "refresh", "Reload", (_e, cx) => this.load(cx))))
      .child(preview("fp-preview", path, this.text, this.code, this.source)
        ?? div().p(12).text_size(12).text_color(t.dim).child(this.error ?? "Loading…"));
  }
}

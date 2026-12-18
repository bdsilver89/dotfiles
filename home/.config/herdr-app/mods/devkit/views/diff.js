// A diff as a pane: props { root, on, path, mode, base, fresh, commit, whole, ignoreWs }. Side-by-side by default.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, window } from "../lib/host.js";
import { header, iconButton } from "../lib/ui.js";
import { pairs, stats, diffView } from "../lib/diff.js";
import { loadDiff } from "./changes.js";
import { editFile } from "./files.js";

export default class Diff {
  init(p, cx) {
    this.p = { ...p }; this.split = true; this.rows = []; this.paired = null;
    this.load(cx);
    cx.timer.every(5000, (cx) => { if (window()?.visible !== false) this.load(cx); });
  }

  load(cx, force) {
    if (this.loading && !force) return;
    this.loading = true;
    const seq = this.seq = (this.seq ?? 0) + 1;
    cx.spawn(async (cx) => {
      try {
        const rows = await loadDiff({ ...this.p });
        if (seq !== this.seq) return;
        rows.key = `${this.p.whole}|${this.p.ignoreWs}`;
        if (rows.key !== this.rows.key || JSON.stringify(rows) !== JSON.stringify(this.rows)) { this.rows = rows; this.paired = null; }
      } finally { if (seq === this.seq) this.loading = false; cx.notify(); }
    });
  }

  render(_cx) {
    const t = theme(), p = this.p, s = stats(this.rows);
    const label = p.mode === "staged" ? "staged" : p.mode === "branch" ? `vs ${p.base?.slice(0, 7) ?? "base"}` : p.mode === "commits" ? `commit ${p.commit?.slice(0, 7) ?? ""}` : "working tree";
    const toggle = (key, cx) => { this.p[key] = !this.p[key]; this.load(cx, true); cx.notify(); };
    return v_flex().size_full().min_h(0).bg(t.background).text_color(t.foreground)
      .child(header(p.path?.split("/").pop() ?? "Diff",
        h_flex().gap(6).text_size(11).child(div().text_color(t.dim).child(label)).child(div().text_color(t.ansi2).child(`+${s.add}`)).child(div().text_color(t.ansi1).child(`−${s.del}`)),
        iconButton("dv-whole", "expand", p.whole ? "Show only the changes" : "Show the whole file", (_e, cx) => toggle("whole", cx), { active: Boolean(p.whole) }),
        iconButton("dv-ws", "whitespace", p.ignoreWs ? "Show whitespace changes" : "Hide whitespace changes", (_e, cx) => toggle("ignoreWs", cx), { active: Boolean(p.ignoreWs) }),
        iconButton("dv-split", this.split ? "unified" : "columns", this.split ? "Unified" : "Side by side", (_e, cx) => { this.split = !this.split; cx.notify(); }, { active: this.split }),
        iconButton("dv-edit", "edit", "Edit in a split", () => editFile(`${p.root}/${p.path}`, p.root)),
        iconButton("dv-refresh", "refresh", "Refresh", (_e, cx) => this.load(cx), { busy: this.loading })))
      .child(div().px(12).py(4).flex_none().text_size(11).text_color(t.dim).truncate().child(p.path ?? ""))
      .child(div().flex_1().min_h(0).child(diffView("dv-diff", this.rows, this.split ? "split" : "unified", this.split ? (this.paired ??= pairs(this.rows)) : null)));
  }
}

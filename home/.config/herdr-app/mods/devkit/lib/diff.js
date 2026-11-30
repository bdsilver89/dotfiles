// Unified and side-by-side diff rendering over a virtual list, so long diffs
// only draw the rows on screen.
import { div } from "gpui-kit";
import { h_flex, v_virtual_list, Scrollbar } from "gpui-base";
import { theme, settings } from "./host.js";

const untab = (s) => s.replace(/[^\t]*\t/g, (m) => m.slice(0, -1).padEnd(m.length - 1 - ((m.length - 1) % 4) + 4));
const clip = (s) => (s.length > 2000 ? s.slice(0, 2000) + " …" : s) || " ";

// Unified lines (from the first @@) to rows: { kind: "@" | "+" | "-" | " " | "", old, new, text }.
export function parse(lines) {
  let o = 0, n = 0;
  const rows = [];
  for (const line of lines) {
    const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/.exec(line);
    if (m) { o = +m[1]; n = +m[2]; rows.push({ kind: "@", text: line }); continue; }
    const k = line[0], text = clip(untab(line.slice(1)));
    if (k === "-") rows.push({ kind: k, old: o++, text });
    else if (k === "+") rows.push({ kind: k, new: n++, text });
    else if (k === " ") rows.push({ kind: k, old: o++, new: n++, text });
    else if (line.startsWith("\\")) continue;
    else rows.push({ kind: "", text: line });
  }
  return rows;
}

// Pairs each run of removals with the additions after it: { left, right } rows.
export function pairs(rows) {
  const out = [];
  for (let i = 0; i < rows.length;) {
    const r = rows[i];
    if (r.kind === "-" || r.kind === "+") {
      const del = [], add = [];
      while (i < rows.length && rows[i].kind === "-") del.push(rows[i++]);
      while (i < rows.length && rows[i].kind === "+") add.push(rows[i++]);
      for (let j = 0; j < Math.max(del.length, add.length); j++) out.push({ left: del[j] ?? null, right: add[j] ?? null });
    } else { out.push(r.kind === " " ? { left: r, right: r } : { head: r }); i++; }
  }
  return out;
}

export function stats(rows) {
  let add = 0, del = 0;
  for (const r of rows) { if (r.kind === "+") add++; else if (r.kind === "-") del++; }
  return { add, del };
}

const metrics = () => {
  const size = Number(settings().font_size) || 13;
  return { size, height: Math.ceil(size * 1.7), char: size * 0.62, font: settings().font_family ?? "JetBrains Mono" };
};

function gutter(num, width, t) {
  return div().w(width).flex_none().pr(6).text_right().text_color(t.dim).child(num == null ? "" : String(num));
}

// The line a clicked diff row stands for: { line, side: "new" | "old", code }, or null.
// Split rows prefer the new side.
export function lineOf(rowOrPair) {
  const r = rowOrPair?.head ? null : rowOrPair?.right ?? rowOrPair?.left ?? rowOrPair;
  if (!r || !r.kind || r.kind === "@") return null;
  return r.kind === "-" ? { line: r.old, side: "old", code: r.text } : { line: r.new, side: "new", code: r.text };
}

// rows: parse() output. mode: "unified" | "split". Fills its parent.
// opts.onPick(rowOrPair, cx): a row was clicked (virtual rows can't carry their
// own handlers, so this rides the list's on_item_click). opts.marked(rowOrPair):
// draw the row as having a note.
export function diffView(id, rows, mode, paired, opts = {}) {
  const t = theme(), m = metrics();
  const maxNum = rows.reduce((x, r) => Math.max(x, r.old ?? 0, r.new ?? 0), 0);
  const gw = Math.ceil(Math.max(3, String(maxNum).length) * m.char) + 10;
  const addBg = t.ansi2 + "22", delBg = t.ansi1 + "22", addGut = t.ansi2 + "33", delGut = t.ansi1 + "33";
  const hunk = (r) => div().w_full().h(m.height).flex_none().px(10).flex().items_center().bg(t.accent + "14").text_color(t.accent).truncate().child(r.text);

  if (mode === "split") {
    const list = paired ?? pairs(rows);
    const side = (r, which) => {
      const bg = !r ? t.raised + "80" : r.kind === "-" ? delBg : r.kind === "+" ? addBg : null;
      const gbg = !r ? null : r.kind === "-" ? delGut : r.kind === "+" ? addGut : null;
      return h_flex().flex_1().min_w(0).h_full().when(Boolean(bg), (e) => e.bg(bg))
        .child(gutter(r ? (which === "l" ? r.old : r.new) : null, gw, t).h_full().flex().items_center().justify_end().when(Boolean(gbg), (e) => e.bg(gbg)))
        .child(div().flex_1().min_w(0).pl(6).truncate().child(r ? r.text : ""));
    };
    let vlist = v_virtual_list(id, list.length, m.height, (i) => String(i), (range) => list.slice(range.start, range.end).map((p) =>
      p.head ? (p.head.kind === "@" ? hunk(p.head) : div().h(m.height).px(10).text_color(t.dim).truncate().child(p.head.text))
        : h_flex().w_full().h(m.height).flex_none().items_center().when(Boolean(opts.marked?.(p)), (e) => e.border_l(3).border_color(t.accent))
          .child(side(p.left, "l")).child(div().w(1).h_full().bg(t.border)).child(side(p.right, "r")))).size_full();
    if (opts.onPick) vlist = vlist.on_item_click((key, cx) => opts.onPick(list[Number(key)], cx));
    return div().size_full().relative().font_family(m.font).text_size(m.size)
      .child(vlist)
      .child(Scrollbar.vertical(id).viewport_from_layout().absolute().inset_0());
  }

  const longest = rows.reduce((x, r) => Math.max(x, r.text.length), 0);
  const withPick = (el, pick) => (opts.onPick ? el.on_item_click(pick) : el);
  return div().size_full().relative().font_family(m.font).text_size(m.size)
    .child(div().id(`${id}-x`).size_full().overflow_x_scrollbar()
      .child(div().h_full().min_w(Math.max(300, longest * m.char + gw * 2 + 30)).w_full()
        .child(withPick(v_virtual_list(id, rows.length, m.height, (i) => String(i), (range) => rows.slice(range.start, range.end).map((r) => {
          if (r.kind === "@") return hunk(r);
          if (!r.kind) return div().h(m.height).px(10).flex().items_center().text_color(t.dim).child(r.text);
          const bg = r.kind === "+" ? addBg : r.kind === "-" ? delBg : null, gbg = r.kind === "+" ? addGut : r.kind === "-" ? delGut : null;
          return h_flex().w_full().h(m.height).flex_none().items_center().when(Boolean(bg), (e) => e.bg(bg)).when(Boolean(opts.marked?.(r)), (e) => e.border_l(3).border_color(t.accent))
            .child(h_flex().h_full().flex_none().items_center().when(Boolean(gbg), (e) => e.bg(gbg)).child(gutter(r.old, gw, t)).child(gutter(r.new, gw, t)))
            .child(div().w(16).flex_none().text_center().text_color(r.kind === "+" ? t.ansi2 : r.kind === "-" ? t.ansi1 : t.dim).child(r.kind === " " ? "" : r.kind))
            .child(div().flex_1().whitespace_nowrap().child(r.text));
        })).size_full(), (key, cx) => opts.onPick?.(rows[Number(key)], cx)))))
    .child(Scrollbar.vertical(id).viewport_from_layout().absolute().inset_0());
}

// Unified and side-by-side diff rendering over a virtual list, so long diffs
// only draw the rows on screen.
import { div } from "gpui-kit";
import { h_flex, v_virtual_list, Scrollbar } from "gpui-base";
import { theme, settings } from "./host.js";

const untab = (s) => s.replace(/[^\t]*\t/g, (m) => m.slice(0, -1).padEnd(m.length - 1 - ((m.length - 1) % 4) + 4));
const clip = (s) => (s.length > 2000 ? s.slice(0, 2000) + " …" : s) || " ";

// Unified lines (from the first @@) to rows: { kind: "@" | "+" | "-" | " " | "", old, new, text }.
// Each "@" row carries `hunk`, an index into rows.hunks: that hunk's raw
// lines, for staging it on its own. Changed rows carry `hl`, the changed words.
export function parse(lines) {
  let o = 0, n = 0, cur = null;
  const rows = [], hunks = [];
  for (const line of lines) {
    const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/.exec(line);
    if (m) { o = +m[1]; n = +m[2]; cur = [line]; hunks.push(cur); rows.push({ kind: "@", text: line, hunk: hunks.length - 1, old: o, new: n }); continue; }
    if (cur && (line[0] === "-" || line[0] === "+" || line[0] === " " || line[0] === "\\")) cur.push(line);
    const k = line[0], text = clip(untab(line.slice(1)));
    if (k === "-") rows.push({ kind: k, old: o++, text });
    else if (k === "+") rows.push({ kind: k, new: n++, text });
    else if (k === " ") rows.push({ kind: k, old: o++, new: n++, text });
    else if (line.startsWith("\\")) continue;
    else rows.push({ kind: "", text: line });
  }
  rows.hunks = hunks;
  return words(rows);
}

// The patch that applies one hunk: the file's diff header and that hunk.
export const hunkPatch = (rows, hunk) => [...(rows.header ?? []), ...rows.hunks[hunk]].join("\n") + "\n";

// --- changed words ---
const TOK = /\w+|\s+|[^\w\s]/g;

// Character ranges [[start, end], ...] that differ between a and b, by a
// longest common subsequence over words. null when the lines share too little
// for marking words to help.
export function wordRanges(a, b) {
  const ta = a.match(TOK) ?? [], tb = b.match(TOK) ?? [];
  if (!ta.length || !tb.length || ta.length * tb.length > 60000) return null;
  const n = ta.length, m = tb.length, dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = ta[i] === tb[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const keepA = new Uint8Array(n), keepB = new Uint8Array(m);
  for (let i = 0, j = 0; i < n && j < m;) {
    if (ta[i] === tb[j]) { keepA[i++] = 1; keepB[j++] = 1; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++;
  }
  const ranges = (toks, keep) => {
    const out = [];
    let at = 0;
    toks.forEach((tk, i) => {
      if (!keep[i]) { const last = out[out.length - 1]; if (last && last[1] === at) last[1] += tk.length; else out.push([at, at + tk.length]); }
      at += tk.length;
    });
    return out;
  };
  const ra = ranges(ta, keepA), rb = ranges(tb, keepB);
  const changed = (r, len) => r.reduce((x, [s, e]) => x + e - s, 0) / Math.max(1, len);
  if (changed(ra, a.length) > 0.6 && changed(rb, b.length) > 0.6) return null;
  return [ra, rb];
}

// Marks changed words on each removed line paired with the added line in the same place of its run.
function words(rows) {
  for (let i = 0; i < rows.length;) {
    if (rows[i].kind !== "-") { i++; continue; }
    const del = [], add = [];
    while (i < rows.length && rows[i].kind === "-") del.push(rows[i++]);
    while (i < rows.length && rows[i].kind === "+") add.push(rows[i++]);
    for (let j = 0; j < Math.min(del.length, add.length, 200); j++) {
      const r = del[j].text.length < 600 && add[j].text.length < 600 ? wordRanges(del[j].text, add[j].text) : null;
      if (r) { del[j].hl = r[0]; add[j].hl = r[1]; }
    }
  }
  return rows;
}

// A line's text, with its changed words on a stronger tint.
function code(r, strong) {
  if (!r.hl?.length) return r.text;
  const out = [];
  let at = 0;
  for (const [s, e] of r.hl) {
    if (s > at) out.push(div().flex_none().whitespace_nowrap().child(r.text.slice(at, s)));
    out.push(div().flex_none().whitespace_nowrap().rounded(2).bg(strong).child(r.text.slice(s, e)));
    at = e;
  }
  if (at < r.text.length) out.push(div().flex_none().whitespace_nowrap().child(r.text.slice(at)));
  return h_flex().children(out);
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
  const addBg = t.ansi2 + "22", delBg = t.ansi1 + "22", addGut = t.ansi2 + "33", delGut = t.ansi1 + "33", addWord = t.ansi2 + "55", delWord = t.ansi1 + "55";
  const hunk = (r) => div().w_full().h(m.height).flex_none().px(10).flex().items_center().bg(t.accent + "14").text_color(t.accent).truncate().child(r.text);

  if (mode === "split") {
    const list = paired ?? pairs(rows);
    const side = (r, which) => {
      const bg = !r ? t.raised + "80" : r.kind === "-" ? delBg : r.kind === "+" ? addBg : null;
      const gbg = !r ? null : r.kind === "-" ? delGut : r.kind === "+" ? addGut : null;
      return h_flex().flex_1().min_w(0).h_full().when(Boolean(bg), (e) => e.bg(bg))
        .child(gutter(r ? (which === "l" ? r.old : r.new) : null, gw, t).h_full().flex().items_center().justify_end().when(Boolean(gbg), (e) => e.bg(gbg)))
        .child(div().flex_1().min_w(0).pl(6).overflow_hidden().whitespace_nowrap().child(r ? code(r, r.kind === "-" ? delWord : addWord) : ""));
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
            .child(div().flex_1().whitespace_nowrap().child(code(r, r.kind === "-" ? delWord : addWord)));
        })).size_full(), (key, cx) => opts.onPick?.(rows[Number(key)], cx)))))
    .child(Scrollbar.vertical(id).viewport_from_layout().absolute().inset_0());
}

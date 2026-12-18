// Markdown documents for the viewer: split into sections at headings (so the
// outline can jump to one), and notes on passages, kept per file until sent.
import { shared, setShared } from "./host.js";

export const isMarkdown = (path) => /\.(md|markdown|mdx)$/i.test(path ?? "");

// `rel` against folder `dir`, with . and .. folded.
export function resolvePath(dir, rel) {
  if (/^([a-zA-Z]:)?[\\/]/.test(rel)) return rel;
  const parts = dir.replace(/\\/g, "/").split("/");
  for (const seg of rel.replace(/\\/g, "/").split("/")) {
    if (seg === "..") { if (parts.length > 1) parts.pop(); }
    else if (seg && seg !== ".") parts.push(seg);
  }
  return parts.join("/");
}

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;

export const headingSlug = (title) => String(title).toLowerCase().replace(/<[^>]*>|[`*_~[\]()]/g, "").trim().replace(/[^\p{L}\p{N}\s-]/gu, "").replace(/\s+/g, "-");

// [{ start, end, level, title, slug }]: a section runs from its heading to the
// next one. Text before the first heading is a level-0 section when not blank.
export function sections(text) {
  const out = [];
  let fence = null, at = 0, cur = { start: 0, level: 0, title: "", slug: "" };
  for (const line of text.split("\n")) {
    const f = FENCE.exec(line);
    if (f) { if (!fence) fence = f[1][0]; else if (f[1][0] === fence) fence = null; }
    else if (!fence) {
      const h = HEADING.exec(line);
      if (h && at > 0) {
        cur.end = at; out.push(cur);
        cur = { start: at, level: h[1].length, title: h[2], slug: headingSlug(h[2]) };
      } else if (h) cur = { start: 0, level: h[1].length, title: h[2], slug: headingSlug(h[2]) };
    }
    at += line.length + 1;
  }
  cur.end = text.length; out.push(cur);
  return out.filter((s) => s.level > 0 || text.slice(s.start, s.end).trim());
}

// Notes on a file: [{ at, quote, start, text }]. `quote` is the Markdown that
// was selected and `start` where it was; a note follows its quote when the
// file changes, and is outdated when the quote is gone.
const KEY = "devkit.mdnotes";
const scope = (on, path) => JSON.stringify([on ?? null, path]);
export const mdNotes = (on, path) => shared(KEY)?.[scope(on, path)] ?? [];

export function setMdNotes(on, path, list) {
  const all = { ...(shared(KEY) ?? {}) };
  if (list.length) all[scope(on, path)] = list; else delete all[scope(on, path)];
  setShared(KEY, all);
}

// { start, end } of a note's quote in `text`, or null when it's gone (or the note has none).
export function locate(text, note) {
  if (!note.quote) return null;
  if (text.slice(note.start, note.start + note.quote.length) === note.quote) return { start: note.start, end: note.start + note.quote.length };
  const i = text.indexOf(note.quote);
  return i < 0 ? null : { start: i, end: i + note.quote.length };
}

const lineOf = (text, offset) => text.slice(0, offset).split("\n").length;

export function mdMessage(path, text, notes) {
  const list = notes.map((n, i) => {
    const at = locate(text, n);
    const where = !n.quote ? "General" : at ? `Line ${lineOf(text, at.start)}` : "A passage that has since changed";
    const quote = n.quote ? `\n   > ${n.quote.trim().replace(/\s*\n\s*/g, " ").slice(0, 240)}` : "";
    return `${i + 1}. ${where}: ${n.text}${quote}`;
  });
  return `Review notes on ${path}:\n\n${list.join("\n")}\n\nAddress each note (update the document, and the code where a note asks for it), then summarize what you changed for each one.`;
}

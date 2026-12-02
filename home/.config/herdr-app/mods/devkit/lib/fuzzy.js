// Fuzzy file matching for Go to file: every word of the query must appear in
// the path, in order within the word, words in any order. Whole words in the
// file name score highest, then in the path, then scattered letters.

// { words, line }: a trailing ":12" (or "file:12:3") asks for a line.
export function parseQuery(q) {
  const m = /^(.*?)(?::(\d+)(?::\d+)?)?\s*$/.exec(q);
  return { words: (m?.[1] ?? q).toLowerCase().split(/\s+/).filter(Boolean), line: m?.[2] ? Number(m[2]) : null };
}

// Score of one word in a lowercased path, or -1 when its letters aren't all there in order.
function wordScore(path, base, w) {
  const inBase = base.indexOf(w);
  if (inBase >= 0) return 100 + (inBase === 0 ? 40 : 0) + (base.length === w.length ? 60 : 0) - base.length * 0.1;
  const inPath = path.indexOf(w);
  if (inPath >= 0) return 50 + (path[inPath - 1] === "/" || inPath === 0 ? 15 : 0);
  let at = 0, gaps = 0, last = -1;
  for (const ch of w) {
    const i = path.indexOf(ch, at);
    if (i < 0) return -1;
    if (last >= 0 && i !== last + 1) gaps++;
    last = i; at = i + 1;
  }
  return 20 - gaps * 3 + (last >= path.length - base.length ? 8 : 0);
}

// The best `limit` of `paths` for `words`: [{ path, score }], best first.
export function rank(paths, words, limit = 200) {
  const out = [];
  for (const path of paths) {
    const lower = path.toLowerCase(), base = lower.slice(lower.lastIndexOf("/") + 1);
    let score = 0;
    for (const w of words) {
      const s = wordScore(lower, base, w);
      if (s < 0) { score = -1; break; }
      score += s;
    }
    if (score >= 0) out.push({ path, score: score - path.length * 0.02 });
  }
  out.sort((a, b) => b.score - a.score || a.path.length - b.path.length);
  return out.slice(0, limit);
}

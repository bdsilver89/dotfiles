// Changes: working tree, staged, the whole branch against its base (or since
// you last marked it reviewed), or one commit at a time. Per-file and per-hunk
// staging, changed words marked, files ticked as viewed, unified or
// side-by-side diffs, and a commit box.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, Input } from "gpui-base";
import { theme, readTextFile, writeTextFile, watchFolder, window, run, notify, shared, setShared, appHome } from "../lib/host.js";
import { location, locationKey, git, sh, repoInfo, icon, cached, invalidate, ago } from "../lib/ctx.js";
import { header, iconButton, segmented, button, empty, errorBox, newInput, scrollArea, str } from "../lib/ui.js";
import { parse, pairs, diffView, lineOf, hunkPatch } from "../lib/diff.js";
import { notesFor, addNote, removeNote, clearNotes, sendNotes } from "../lib/notes.js";
import { editFile } from "./files.js";
import { isMarkdown } from "../lib/markdown.js";

const MODES = [{ id: "working", label: "Working" }, { id: "staged", label: "Staged" }, { id: "branch", label: "Branch" }, { id: "commits", label: "Commits" }];

// "Mark reviewed" snapshots the checkout (commits and uncommitted changes, via
// `git stash create`, which changes nothing) so Branch can show only what
// changed since. Per machine, repo and branch.
const REVIEWED = "devkit.reviewed";
const reviewKey = (repo) => JSON.stringify([repo.on ?? null, repo.main, repo.branch]);
export const reviewedAt = (repo) => (repo ? shared(REVIEWED)?.[reviewKey(repo)] ?? null : null);

export async function markReviewed(repo) {
  const snap = await git(repo.root, ["stash", "create"], repo.on);
  const sha = snap.ok && snap.out ? snap.out : (await git(repo.root, ["rev-parse", "HEAD"], repo.on)).out;
  if (!sha) throw new Error("Couldn't record this state");
  const all = { ...(shared(REVIEWED) ?? {}) };
  all[reviewKey(repo)] = { sha, at: Date.now() };
  const keys = Object.keys(all).sort((a, b) => all[b].at - all[a].at);
  for (const k of keys.slice(100)) delete all[k];
  setShared(REVIEWED, all);
}

// Files ticked as viewed, per diff (repo, mode, base or commit). A tick holds
// while the file's changed lines stay the same.
const VIEWED = "devkit.viewed";
export const changedHash = (rows) => {
  let h = 0;
  for (const r of rows) if (r.kind === "+" || r.kind === "-") { const s = r.kind + r.text; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; }
  return h;
};

// Applies one hunk's patch to the index (reversed: takes it out).
export async function applyHunk(repo, patch, reverse) {
  const args = ["apply", "--cached", "--recount", ...(reverse ? ["-R"] : [])];
  if (repo.on) return sh("sh", ["-c", 'p="$1"; shift; printf %s "$p" | git apply "$@" -', "sh", patch, ...args.slice(1)], { cwd: repo.root, on: repo.on });
  const file = `${appHome()}/.devkit-hunk.diff`;
  await writeTextFile(file, patch, await readTextFile(file).catch(() => null));
  return sh("git", [...args, file], { cwd: repo.root });
}

export async function mergeBase(repo) {
  return cached(`base:${repo.root}:${repo.branch}`, 60000, async () => {
    const r = await git(repo.root, ["merge-base", "HEAD", `origin/${repo.defaultBranch}`], repo.on);
    return r.ok ? r.out : null;
  });
}

// The diff of one file as parse() rows.
export async function loadDiff({ root, on, path, mode, base, fresh, commit, whole, ignoreWs }) {
  if (fresh) {
    const text = await readTextFile(`${root}/${path}`, { on }).catch(() => null);
    if (text === null) return parse(["Cannot read this file"]);
    if (text.includes("\0")) return parse(["Binary file"]);
    const lines = text.replace(/\n$/, "").split("\n").slice(0, 5000);
    return parse([`@@ -0,0 +1,${lines.length} @@ new file`, ...lines.map((l) => "+" + l)]);
  }
  const args = mode === "staged" ? ["diff", "--cached"] : mode === "branch" ? ["diff", base] : mode === "commits" ? ["show", "--format=", "--diff-merges=first-parent", commit] : ["diff", "HEAD"];
  const r = await git(root, [...args, "--no-ext-diff", "--no-color", "--no-renames", whole ? "-U100000" : "-U3", ...(ignoreWs ? ["-w"] : []), "--", path], on);
  if (!r.ok) return parse([r.err || "git diff failed"]);
  const all = r.out.split("\n"), first = all.findIndex((l) => l.startsWith("@@"));
  const rows = parse(first < 0 ? [/Binary/.test(r.out) ? "Binary file changed" : ignoreWs ? "Only whitespace changed" : "No text changes"] : all.slice(first, first + 20000));
  rows.header = first < 0 ? [] : all.slice(0, first);
  return rows;
}

function numstat(out, into) {
  for (const entry of out.split("\0")) {
    const [a, d, ...rest] = entry.split("\t");
    if (!rest.length) continue;
    into[rest.join("\t")] = { add: Number(a) || 0, del: Number(d) || 0 };
  }
}

export default class Changes {
  init(_p, cx) {
    this.mode = "working"; this.split = false; this.files = []; this.rows = []; this.paired = null; this.key = null;
    this.message = ""; this.whole = false; this.ignoreWs = false; this.since = false; this.commits = null; this.commit = null; this.hunkAt = null;
    this.input = newInput("Commit message (staged changes)", this, "typing");
    this.input.on("change", (_e, cx) => { const had = Boolean(this.message.trim()); this.message = this.input.value(); if (had !== Boolean(this.message.trim())) cx.notify(); });
    this.input.on("submit", (_e, cx) => this.commit(cx));
    // A note on a clicked diff line, for the agent on this branch.
    this.noteAt = null;
    this.noteInput = newInput("Note for the agent: what should change here?", this, "typingNote");
    this.noteInput.on("submit", (_e, cx) => this.saveNote(cx));
    cx.timer.every(15000, (cx) => { if (window()?.visible !== false) this.load(cx); });
  }

  close() { this.watch?.cancel(); }

  load(cx, force = false) {
    const key = locationKey(), { cwd, on } = location();
    if (key !== this.key) { this.key = key; this.repo = null; this.files = []; this.selected = null; this.rows = []; this.watch?.cancel(); this.watching = false; }
    if (!cwd || (this.loading === key && !force)) return;
    this.loading = key;
    const mode = this.mode;
    cx.spawn(async (cx) => {
      try {
        const repo = await repoInfo(cwd, on);
        if (this.key !== key) return;
        this.repo = repo;
        if (!repo) { this.error = "Not a git repository"; return; }
        const { root } = repo, files = [];
        if (mode === "working") {
          const [st, ns] = await Promise.all([
            git(root, ["status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"], on),
            git(root, ["diff", "HEAD", "--numstat", "-z", "--no-renames"], on),
          ]);
          if (!st.ok) throw new Error(st.err);
          const n = {}; numstat(ns.out, n);
          for (const e of st.out.split("\0").filter(Boolean).slice(0, 2000)) {
            const x = e[0], y = e[1], path = e.slice(3), fresh = x === "?";
            const status = x === "U" || y === "U" ? "U" : fresh || x === "A" ? "A" : x === "D" || y === "D" ? "D" : "M";
            files.push({ path, status, fresh, staged: !fresh && x !== " ", unstaged: fresh || y !== " ", ...(n[path] ?? { add: 0, del: 0 }) });
          }
        } else if (mode === "commits" && !this.commit) {
          const base = await mergeBase(repo);
          const r = await git(root, ["log", "--format=%H%x1f%h%x1f%s%x1f%an%x1f%ar", "-n", "100", base ? `${base}..HEAD` : "HEAD"], on);
          if (this.key !== key || this.mode !== mode) return;
          this.commits = r.ok ? r.out.split("\n").filter(Boolean).map((l) => { const [sha, short, subject, author, when] = l.split("\x1f"); return { sha, short, subject, author, when }; }) : [];
        } else {
          let base = mode === "branch" ? await mergeBase(repo) : null;
          if (mode === "branch" && !base) throw new Error(`No merge base with origin/${repo.defaultBranch}`);
          // Since the last review, when that snapshot still exists.
          this.sinceGone = false;
          const rev = mode === "branch" && this.since ? reviewedAt(repo) : null;
          if (rev) {
            if ((await git(root, ["cat-file", "-e", `${rev.sha}^{commit}`], on)).ok) base = rev.sha;
            else this.sinceGone = true;
          }
          this.base = base; this.sinceBase = Boolean(rev) && !this.sinceGone;
          const range = mode === "staged" ? ["--cached"] : mode === "commits" ? ["show", "--format=", "--diff-merges=first-parent", this.commit] : [base];
          const cmd = mode === "commits" ? [] : ["diff"];
          const [ns, names] = await Promise.all([
            git(root, [...cmd, ...range, "--numstat", "-z", "--no-renames"], on),
            git(root, [...cmd, ...range, "--name-status", "-z", "--no-renames"], on),
          ]);
          if (!names.ok) throw new Error(names.err);
          const n = {}; numstat(ns.out, n);
          const parts = names.out.split("\0").filter(Boolean);
          for (let i = 0; i + 1 < parts.length; i += 2) files.push({ path: parts[i + 1], status: parts[i][0], ...(n[parts[i + 1]] ?? { add: 0, del: 0 }) });
        }
        if (this.key !== key || this.mode !== mode) return;
        this.files = files; this.error = null;
        if (this.selected && !files.some((f) => f.path === this.selected)) this.selected = null;
        if (!this.selected && files.length && !this.dismissed) this.selected = files[0].path;
        if (this.selected) await this.loadFile(this.selected, key);
        if (!on && !this.watching) this.watchRoot(root, key, cx);
      } catch (e) { if (this.key === key) this.error = String(e?.message ?? e); }
      finally { if (this.loading === key) this.loading = false; cx.notify(); }
    });
  }

  watchRoot(root, key, cx) {
    this.watching = true;
    cx.spawn(async (cx) => {
      try {
        while (this.key === key) {
          this.watch = watchFolder(root);
          const changed = await this.watch;
          if (this.key !== key || !changed.length) continue;
          await cx.sleep(1200);
          if (changed.every((p) => p.includes("/.git/objects/") || p.endsWith(".lock"))) continue;
          invalidate(`ab:${root}`);
          this.load(cx);
        }
      } catch { this.watching = false; }
    });
  }

  async loadFile(path, key) {
    const f = this.files.find((x) => x.path === path);
    if (!f || !this.repo) return;
    const seq = this.fileSeq = (this.fileSeq ?? 0) + 1;
    const rows = await loadDiff({ ...this.diffProps(f) });
    if (this.key === key && this.selected === path && seq === this.fileSeq) {
      this.rows = rows; this.paired = null;
      const seen = this.viewedMap()[path];
      if (seen && seen.h !== changedHash(rows)) this.setViewed(path, null);
    }
  }

  pick(path, cx) {
    this.selected = this.selected === path ? null : path; this.dismissed = !this.selected; this.rows = [];
    const key = this.key;
    if (this.selected) cx.spawn(async (cx) => { await this.loadFile(path, key); cx.notify(); });
    cx.notify();
  }

  setMode(mode, cx) { if (mode === this.mode) return; this.mode = mode; this.files = []; this.rows = []; this.selected = null; this.dismissed = false; this.commit = null; this.hunkAt = null; this.load(cx, true); cx.notify(); }

  // Everything loadDiff and the diff pane need for a file of the current diff.
  diffProps(f) {
    return { root: this.repo.root, on: this.repo.on, path: f.path, mode: this.mode, base: this.base, fresh: this.mode === "working" && Boolean(f.fresh),
      commit: this.commit, whole: this.whole, ignoreWs: this.ignoreWs };
  }

  // Reloads the open file's diff (after a view option changes).
  reloadFile(cx) {
    this.hunkAt = null;
    const path = this.selected, key = this.key;
    if (path) cx.spawn(async (cx) => { await this.loadFile(path, key); cx.notify(); });
    cx.notify();
  }

  openCommit(sha, cx) { this.commit = sha; this.files = []; this.rows = []; this.selected = null; this.dismissed = false; this.load(cx, true); cx.notify(); }

  // --- viewed ---
  viewScope() { return JSON.stringify([this.repo?.on ?? null, this.repo?.root, this.mode, this.mode === "commits" ? this.commit : this.mode === "branch" ? this.base : null]); }
  viewedMap() { return shared(VIEWED)?.[this.viewScope()]?.files ?? {}; }
  isViewed(f) { const v = this.viewedMap()[f.path]; return Boolean(v) && v.n === `${f.add}/${f.del}`; }

  setViewed(path, entry) {
    const all = { ...(shared(VIEWED) ?? {}) }, scope = this.viewScope();
    const files = { ...(all[scope]?.files ?? {}) };
    if (entry) files[path] = entry; else delete files[path];
    all[scope] = { at: Date.now(), files };
    const keys = Object.keys(all).sort((a, b) => all[b].at - all[a].at);
    for (const k of keys.slice(60)) delete all[k];
    setShared(VIEWED, all);
  }

  // Ticks the open file and moves on to the next one not viewed (or unticks it).
  toggleViewed(f, cx) {
    if (this.isViewed(f)) { this.setViewed(f.path, null); return cx.notify(); }
    if (f.path !== this.selected || !this.rows.length) return;
    this.setViewed(f.path, { n: `${f.add}/${f.del}`, h: changedHash(this.rows) });
    const i = this.files.indexOf(f), next = [...this.files.slice(i + 1), ...this.files.slice(0, i)].find((x) => !this.isViewed(x));
    if (next) this.pick(next.path, cx); else cx.notify();
  }

  // --- hunks ---
  // Why a hunk can't be staged or unstaged here, or null when it can.
  hunkBlock(f) {
    if (this.ignoreWs) return "Turn off Hide whitespace to stage hunks.";
    if (this.mode === "staged") return null;
    if (this.mode !== "working") return "Hunks are staged from Working or Staged.";
    if (f?.fresh) return "A new file is staged whole.";
    if (f?.staged && f?.unstaged) return "Partly staged: unstage it, or finish from Staged.";
    return null;
  }

  stageHunk(cx) {
    const repo = this.repo, at = this.hunkAt;
    if (!repo || !at || this.rows.hunks?.[at.hunk] == null) return;
    const reverse = this.mode === "staged";
    cx.spawn(async (cx) => {
      const r = await applyHunk(repo, hunkPatch(this.rows, at.hunk), reverse);
      if (!r.ok) notify({ title: reverse ? "Couldn't unstage the hunk" : "Couldn't stage the hunk", body: String(r.err).slice(0, 400), level: "error" });
      this.hunkAt = null;
      this.load(cx, true);
    });
  }

  review(cx) {
    const repo = this.repo;
    cx.spawn(async (cx) => {
      try { await markReviewed(repo); notify({ title: "Marked reviewed", body: "Since review shows what changes from here.", level: "success", timeout: 3000 }); }
      catch (e) { notify({ title: "Couldn't mark it reviewed", body: String(e?.message ?? e), level: "error" }); }
      cx.notify();
    });
  }

  stage(f, cx) {
    const repo = this.repo;
    cx.spawn(async (cx) => {
      const r = f.staged && !f.unstaged ? await git(repo.root, ["restore", "--staged", "--", f.path], repo.on) : await git(repo.root, ["add", "--", f.path], repo.on);
      if (!r.ok) notify({ title: "git failed", body: r.err, level: "error" });
      this.load(cx, true);
    });
  }

  stageAll(on, cx) {
    const repo = this.repo;
    cx.spawn(async (cx) => {
      const r = await git(repo.root, on ? ["add", "-A"] : ["reset", "-q"], repo.on);
      if (!r.ok) notify({ title: "git failed", body: r.err, level: "error" });
      this.load(cx, true);
    });
  }

  pickLine(rowOrPair, cx) {
    const head = rowOrPair?.head ?? rowOrPair;
    if (head?.kind === "@" && this.selected) { this.hunkAt = { path: this.selected, hunk: head.hunk, old: head.old, new: head.new }; this.noteAt = null; return cx.notify(); }
    const at = lineOf(rowOrPair), sel = this.selected;
    if (!at || !sel) return;
    this.noteAt = { path: sel, ...at };
    this.noteInput.set_value(""); this.noteInput.focus();
    cx.notify();
  }

  saveNote(cx) {
    const text = this.noteInput.value().trim();
    if (!text || !this.noteAt || !this.repo) return;
    addNote(this.repo, { ...this.noteAt, text });
    this.noteAt = null; this.noteInput.set_value(""); this.noteInput.blur();
    cx.notify();
  }

  // Rows with a note get a marker; matched by file, side and line.
  noted(rowOrPair) {
    const at = lineOf(rowOrPair);
    return Boolean(at) && notesFor(this.repo).some((n) => n.path === this.selected && n.side === at.side && n.line === at.line);
  }

  notesBar(t) {
    const notes = notesFor(this.repo);
    if (!notes.length) return null;
    return v_flex().flex_none().border_b(1).border_color(t.border).bg(t.accent + "10")
      .child(h_flex().px(12).py(5).gap(6).items_center().text_size(11.5)
        .child(svg(icon("chat")).size(12).text_color(t.accent))
        .child(div().flex_1().text_color(t.foreground).child(`${notes.length} note${notes.length === 1 ? "" : "s"} for the agent`))
        .child(button("ch-notes-clear", "Clear", (_e, cx) => { clearNotes(this.repo); cx.notify(); }))
        .child(button("ch-notes-send", "Send to agent", (_e, cx) => cx.spawn(async (cx) => { await sendNotes(this.repo); cx.notify(); }), { primary: true, glyph: "agent" })))
      .children(notes.slice(0, 6).map((n) => h_flex().id(`ch-note-${n.at}`).px(12).pb(4).gap(6).items_center().text_size(11)
        .child(div().flex_none().text_color(t.accent).cursor_pointer().child(`${n.path.split("/").pop()}:${n.line}`).on_click((_e, cx) => { if (this.selected !== n.path) this.pick(n.path, cx); }))
        .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(str(n.text)))
        .child(div().id(`ch-note-rm-${n.at}`).cursor_pointer().text_color(t.dim).hover((s) => s.text_color(t.blocked)).child("×")
          .on_click((_e, cx) => { removeNote(this.repo, n.at); cx.notify(); }))))
      .when(notes.length > 6, (e) => e.child(div().px(12).pb(4).text_size(10.5).text_color(t.dim).child(`and ${notes.length - 6} more`)));
  }

  commit(cx) {
    const message = this.message.trim(), repo = this.repo;
    if (!message || !repo || this.busy || !this.files.some((f) => f.staged)) return;
    this.busy = true;
    cx.spawn(async (cx) => {
      const r = await git(repo.root, ["commit", "-m", message], repo.on, { timeout: 120000 });
      this.busy = false;
      if (!r.ok) notify({ title: "Commit failed", body: r.err.slice(0, 500), level: "error" });
      else { this.message = ""; this.input.set_value(""); invalidate(`ab:${repo.root}`); }
      this.load(cx, true);
    });
    cx.notify();
  }

  fileRow(f, t) {
    const parts = f.path.split("/"), name = parts.pop(), on = this.selected === f.path, viewed = this.isViewed(f);
    const color = f.status === "A" ? t.ansi2 : f.status === "D" || f.status === "U" ? t.ansi1 : t.ansi3;
    const checked = f.staged && !f.unstaged, partial = f.staged && f.unstaged;
    return h_flex().id(`ch-${f.path}`).h(26).flex_none().mx(6).px(6).gap(7).items_center().rounded(6).cursor_pointer().text_size(12.5)
      .when(on, (e) => e.bg(t.selected)).hover((s) => s.bg(on ? t.selected : t.hover))
      .drag_paths([`${this.repo.root}/${f.path}`], { on: this.repo.on })
      .on_click((_e, cx) => this.pick(f.path, cx))
      .when(this.mode === "working", (e) => e.child(div().id(`stage-${f.path}`).size(14).flex_none().flex().items_center().justify_center().rounded(3)
        .border_1().border_color(checked || partial ? t.accent : t.input).bg(checked ? t.accent : t.background).text_color(t.accent_foreground)
        .tooltip(checked ? "Unstage" : "Stage").on_click((_e, cx) => { cx.stop_propagation(); this.stage(f, cx); })
        .when(checked, (e) => e.child(svg(icon("check")).size(10))).when(partial, (e) => e.child(div().w(6).h(2).bg(t.accent)))))
      .child(div().w(12).flex_none().text_size(11).text_color(color).child(str(f.status)))
      .child(h_flex().flex_1().min_w(0).child(div().flex_none().max_w(260).truncate().text_color(t.dim).child(parts.length ? parts.join("/") + "/" : "")).child(div().truncate().when(viewed, (e) => e.text_color(t.dim)).child(str(name))))
      .when(f.add > 0, (e) => e.child(div().text_size(11).text_color(viewed ? t.dim : t.ansi2).child(`+${f.add}`)))
      .when(f.del > 0, (e) => e.child(div().text_size(11).text_color(viewed ? t.dim : t.ansi1).child(`−${f.del}`)))
      .when(viewed, (e) => e.child(svg(icon("check")).size(11).text_color(t.done)));
  }

  commitList(t) {
    const list = this.commits ?? [];
    if (!list.length) return empty(this.commits === null || this.loading ? "Loading commits…" : "No commits on this branch yet");
    return scrollArea("ch-commits", list.map((c) => h_flex().id(`ch-c-${c.sha}`).h(40).flex_none().mx(6).px(8).gap(8).items_center().rounded(6).cursor_pointer()
      .hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.openCommit(c.sha, cx))
      .child(svg(icon("commit")).size(13).flex_none().text_color(t.muted))
      .child(v_flex().flex_1().min_w(0)
        .child(div().truncate().text_size(12.5).child(str(c.subject)))
        .child(div().truncate().text_size(10.5).text_color(t.dim).child(`${str(c.short)} · ${str(c.author)} · ${str(c.when)}`)))));
  }

  render(cx) {
    if (locationKey() !== this.key) this.load(cx);
    const t = theme(), repo = this.repo, files = this.files;
    const add = files.reduce((n, f) => n + f.add, 0), del = files.reduce((n, f) => n + f.del, 0);
    const staged = files.filter((f) => f.staged).length;
    const sel = files.find((f) => f.path === this.selected);
    const viewedCount = files.filter((f) => this.isViewed(f)).length, rev = this.mode === "branch" ? reviewedAt(repo) : null;
    const listing = this.mode === "commits" && !this.commit, shown = this.commits?.find((c) => c.sha === this.commit);
    const canCommit = Boolean(this.message.trim()) && staged > 0 && !this.busy;
    const listHeight = Math.min(files.length * 26 + 10, 240);
    return v_flex().size_full().min_h(0).text_color(t.foreground)
      .child(header("Changes",
        files.length ? h_flex().gap(6).text_size(11).child(div().text_color(t.dim).child(viewedCount ? `${viewedCount}/${files.length} viewed` : `${files.length} files`)).child(div().text_color(t.ansi2).child(`+${add}`)).child(div().text_color(t.ansi1).child(`−${del}`)) : null,
        iconButton("ch-whole", "expand", this.whole ? "Show only the changes" : "Show whole files", (_e, cx) => { this.whole = !this.whole; this.reloadFile(cx); }, { active: this.whole }),
        iconButton("ch-ws", "whitespace", this.ignoreWs ? "Show whitespace changes" : "Hide whitespace changes", (_e, cx) => { this.ignoreWs = !this.ignoreWs; this.reloadFile(cx); }, { active: this.ignoreWs }),
        iconButton("ch-split", this.split ? "unified" : "columns", this.split ? "Unified diff" : "Side-by-side diff", (_e, cx) => { this.split = !this.split; cx.notify(); }, { active: this.split }),
        iconButton("ch-refresh", "refresh", "Refresh", (_e, cx) => { invalidate(`base:`); this.load(cx, true); }, { busy: this.loading })))
      .child(segmented("ch-mode", MODES, this.mode, (m, cx) => this.setMode(m, cx)))
      .when(this.mode === "branch" && Boolean(repo), (e) => e.child(h_flex().px(12).pb(6).gap(6).items_center().text_size(11).text_color(t.dim)
        .child(div().flex_1().min_w(0).child(this.sinceBase
          ? `Since you marked it reviewed ${ago(rev?.at)}, including uncommitted`
          : `${repo.branch ?? "HEAD"} vs origin/${repo.defaultBranch} (merge base ${this.base?.slice(0, 7) ?? "…"}), including uncommitted${this.sinceGone ? " · the reviewed state is gone, showing the whole branch" : ""}`))
        .when(Boolean(rev), (e) => e.child(button("ch-since", this.since ? "Whole branch" : "Since review", (_e, cx) => { this.since = !this.since; this.selected = null; this.load(cx, true); cx.notify(); })))
        .child(button("ch-mark", "Mark reviewed", (_e, cx) => this.review(cx), { glyph: "check" }))))
      .when(this.mode === "commits" && Boolean(this.commit), (e) => e.child(h_flex().id("ch-commit-bar").mx(10).mb(6).px(6).h(28).gap(6).items_center().rounded(6).bg(t.raised).cursor_pointer()
        .hover((s) => s.bg(t.hover)).on_click((_e, cx) => { this.commit = null; this.files = []; this.selected = null; this.load(cx, true); cx.notify(); })
        .child(svg(icon("arrow-left")).size(12).text_color(t.muted))
        .child(div().flex_none().text_size(11).text_color(t.accent).child(str(shown?.short ?? this.commit.slice(0, 7))))
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).child(str(shown?.subject)))))
      .when(listing && !this.error, (e) => e.child(div().flex_1().min_h(0).flex().flex_col().child(this.commitList(t))))
      .when(Boolean(this.error), (e) => e.child(errorBox(this.error)))
      .when(!this.error && !files.length && !listing, (e) => e.child(empty(this.loading ? "Loading changes…" : !repo ? "No repository" : this.mode === "staged" ? "Nothing staged" : this.sinceBase ? "Nothing changed since your review" : "No changes")))
      .when(files.length > 0, (e) => e
        .child(div().h(listHeight).flex_none().flex().flex_col().child(scrollArea("ch-files", files.map((f) => this.fileRow(f, t)))))
        .child(this.notesBar(t) ?? div())
        .when(this.mode === "working", (e) => e.child(h_flex().px(12).py(4).gap(6).flex_none().border_b(1).border_color(t.border).text_size(11).text_color(t.dim)
          .child(`${staged} staged`).child(div().flex_1())
          .child(button("ch-stage-all", "Stage all", (_e, cx) => this.stageAll(true, cx)))
          .child(button("ch-unstage-all", "Unstage all", (_e, cx) => this.stageAll(false, cx), { disabled: !staged }))))
        .when(Boolean(sel), (e) => e
          .child(h_flex().h(30).flex_none().px(10).gap(4).items_center().border_t(1).border_b(1).border_color(t.border).bg(t.chrome)
            .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.muted).child(str(sel.path)))
            .child(iconButton("ch-viewed", "check", this.isViewed(sel) ? "Viewed (click to untick)" : "Mark viewed and go to the next file", (_e, cx) => this.toggleViewed(sel, cx), { active: this.isViewed(sel) }))
            .child(iconButton("ch-open-pane", "split", "Open diff in a pane", () => run("pane.split", { direction: "right", mod: "devkit", props: { view: "diff", ...this.diffProps(sel) } })))
            .when(isMarkdown(sel.path) && sel.status !== "D", (e) => e.child(iconButton("ch-md", "book", "Read in the document viewer", () => run("pane.split", { direction: "right", mod: "devkit",
              props: { view: "markdown", path: `${repo.root}/${sel.path}`, on: repo.on } }))))
            .child(iconButton("ch-edit", "edit", "Edit in a split", () => editFile(`${repo.root}/${sel.path}`, repo.root))))
          .when(Boolean(this.hunkAt) && this.hunkAt?.path === sel?.path, (e) => e.child(h_flex().flex_none().px(10).py(6).gap(6).items_center().border_b(1).border_color(t.border).bg(t.surface)
            .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(this.hunkBlock(sel) ? t.dim : t.accent)
              .child(this.hunkBlock(sel) ?? `Hunk at line ${this.mode === "staged" ? this.hunkAt.old : this.hunkAt.new}`))
            .when(!this.hunkBlock(sel), (e) => e.child(button("ch-hunk", this.mode === "staged" ? "Unstage hunk" : "Stage hunk", (_e, cx) => this.stageHunk(cx), { primary: true })))
            .child(button("ch-hunk-x", "Cancel", (_e, cx) => { this.hunkAt = null; cx.notify(); }))))
          .when(Boolean(this.noteAt), (e) => e.child(h_flex().flex_none().px(10).py(6).gap(6).items_center().border_b(1).border_color(t.border).bg(t.surface)
            .child(div().flex_none().text_size(11).text_color(t.accent).child(`${this.noteAt.path.split("/").pop()}:${this.noteAt.line}`))
            .child(div().flex_1().min_w(0).h(26).px(8).flex().items_center().rounded(6).border_1().border_color(this.typingNote ? t.accent : t.border).bg(t.background).cursor_text()
              .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(Input.new(this.noteInput).h_full().w_full().text_size(12).text_color(t.foreground)))
            .child(button("ch-note-add", "Add", (_e, cx) => this.saveNote(cx), { primary: true }))
            .child(button("ch-note-cancel", "Cancel", (_e, cx) => { this.noteAt = null; cx.notify(); }))))
          .child(div().flex_1().min_h(0).child(diffView("ch-diff", this.rows, this.split ? "split" : "unified", this.split ? (this.paired ??= pairs(this.rows)) : null,
            { onPick: (row, cx) => this.pickLine(row, cx), marked: (row) => this.noted(row) }))))
        .when(!sel, (e) => e.child(div().flex_1().min_h(0).p(12).text_size(11.5).text_color(t.dim).child("Select a file to see its diff"))))
      .when(this.mode === "working" && Boolean(repo), (e) => e.child(h_flex().flex_none().p(8).gap(6).border_t(1).border_color(t.border)
        .child(div().id("ch-msg").flex_1().min_w(0).h(28).px(8).flex().items_center().rounded(6).border_1().border_color(this.typing ? t.accent : t.border).cursor_text()
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(Input.new(this.input).h_full().text_size(12).text_color(t.foreground)))
        .child(button("ch-commit", this.busy ? "Committing…" : "Commit", (_e, cx) => this.commit(cx), { primary: true, disabled: !canCommit }))));
  }
}

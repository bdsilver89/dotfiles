// The Files tab of a PR's detail pane: its diff file by file, review comments
// inline as threads (resolvable), click a line to add a pending comment, reply
// to threads, then submit the pending comments with a verdict as one review.
// Pending comments stay local (shared state) until submitted, so nothing
// half-finished sits on GitHub. Everything goes through `gh`.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, Input } from "gpui-base";
import { theme, settings, notify, home, appHome, shared, setShared, readTextFile, writeTextFile } from "../lib/host.js";
import { gh, ghJson, sh, ago, icon, cached, invalidate, repoInfo, ghHost } from "../lib/ctx.js";
import { parse } from "../lib/diff.js";
import { button, markdown, scrollArea, errorBox, newInput, pill, str } from "../lib/ui.js";

const MAX_ROWS = 4000;

// `gh pr diff` output → [{ path, rows, add, del }].
function splitDiff(text) {
  const files = [];
  for (const chunk of text.split(/^diff --git /m).slice(1)) {
    const lines = chunk.split("\n");
    const plus = lines.find((l) => l.startsWith("+++ ")), minus = lines.find((l) => l.startsWith("--- "));
    const path = plus && plus !== "+++ /dev/null" ? plus.slice(6) : minus?.slice(6) ?? lines[0].split(" b/").pop();
    const first = lines.findIndex((l) => l.startsWith("@@"));
    const rows = first < 0 ? parse([/Binary/.test(chunk) ? "Binary file" : "No text changes"]) : parse(lines.slice(first));
    files.push({ path, rows, add: rows.filter((r) => r.kind === "+").length, del: rows.filter((r) => r.kind === "-").length });
  }
  return files;
}

export default class PrReview {
  // p.slug (owner/repo) works without a local checkout; else gh uses p.root's remote.
  constructor(p) { this.p = { ...p, root: p.root ?? null, on: p.on ?? null }; this.located = Boolean(p.root); this.R = p.slug ? ["-R", p.slug] : []; this.base = p.slug ? `repos/${p.slug}` : "repos/{owner}/{repo}";
    this.slug = p.slug ?? null; // resolved from the checkout's remote on load when not given
  }

  init(cx) {
    this.files = null; this.selected = null; this.threads = new Map(); this.draft = null; this.replyTo = null; this.resolved = new Map(); this.shown = new Set();
    this.draftInput = newInput("Leave a comment (Markdown)", this, "typingDraft");
    this.draftInput.on("submit", (_e, cx) => this.postDraft(cx));
    this.replyInput = newInput("Reply", this, "typingReply");
    this.replyInput.on("submit", (_e, cx) => this.postReply(cx));
    this.reviewInput = newInput("Review summary (optional for Approve)", this, "typingReview");
    this.load(cx);
  }

  load(cx, force = false) {
    const id = this.p.slug ?? this.p.root, number = this.p.number;
    if (force) invalidate(`review:${id}:${number}`);
    this.loading = true;
    cx.spawn(async (cx) => {
      try {
        // Opened by slug alone: run gh wherever it's logged in (this computer or a remote).
        if (!this.located) { const h = await ghHost(); this.p.root = h.cwd; this.p.on = h.on; this.located = true; }
        const { root, on } = this.p;
        const [diff, head, comments] = await cached(`review:${id}:${number}`, 20000, () => Promise.all([
          gh(root, ["pr", "diff", String(number), ...this.R, "--color=never"], on).then((r) => { if (!r.ok) throw new Error(r.err); return r.out; }),
          ghJson(root, ["pr", "view", String(number), ...this.R, "--json", "headRefOid"], on).then((x) => x.headRefOid),
          ghJson(root, ["api", "--paginate", `${this.base}/pulls/${number}/comments`], on),
        ]));
        this.files = splitDiff(diff); this.head = head;
        this.slug ??= this.p.slug ?? (await repoInfo(root, on).catch(() => null))?.slug ?? null;
        await this.loadResolved(force);
        // Threads keyed by their first comment, anchored to path + side + line.
        const roots = new Map();
        for (const c of comments ?? []) {
          const rootId = c.in_reply_to_id ?? c.id;
          if (!roots.has(rootId)) roots.set(rootId, { id: rootId, comments: [] });
          const th = roots.get(rootId);
          th.comments.push({ id: c.id, author: c.user?.login, at: c.created_at, body: c.body });
          if (!c.in_reply_to_id) Object.assign(th, { path: c.path, side: c.side ?? "RIGHT", line: c.line, outdated: c.line == null, original: c.original_line });
        }
        this.threads = new Map();
        for (const th of roots.values()) {
          th.comments.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
          if (!this.threads.has(th.path)) this.threads.set(th.path, []);
          this.threads.get(th.path).push(th);
        }
        if (!this.selected || !this.files.some((f) => f.path === this.selected)) this.selected = this.files[0]?.path ?? null;
        this.error = null;
      } catch (e) { this.error = String(e?.message ?? e).slice(0, 300); }
      finally { this.loading = false; cx.notify(); }
    });
  }

  // Thread resolution lives in GraphQL: root comment id → { thread, resolved }.
  async loadResolved(force) {
    if (!this.slug) return;
    const [owner, name] = this.slug.split("/");
    if (force) invalidate(`threads:${this.slug}:${this.p.number}`);
    const r = await cached(`threads:${this.slug}:${this.p.number}`, 20000, () => ghJson(this.p.root, ["api", "graphql",
      "-f", "query=query($owner:String!,$name:String!,$n:Int!){ repository(owner:$owner,name:$name){ pullRequest(number:$n){ reviewThreads(first:100){ nodes{ id isResolved comments(first:1){ nodes{ databaseId } } } } } } }",
      "-F", `owner=${owner}`, "-F", `name=${name}`, "-F", `n=${this.p.number}`], this.p.on)).catch(() => null);
    this.resolved = new Map();
    for (const n of r?.data?.repository?.pullRequest?.reviewThreads?.nodes ?? []) {
      const first = n.comments.nodes[0]?.databaseId;
      if (first) this.resolved.set(first, { thread: n.id, resolved: n.isResolved });
    }
  }

  toggleResolved(th, cx) {
    const info = this.resolved.get(th.id);
    if (!info || this.busy) return;
    this.busy = true; cx.notify();
    cx.spawn(async (cx) => {
      try {
        const op = info.resolved ? "unresolveReviewThread" : "resolveReviewThread";
        await this.api(["api", "graphql", "-f", `query=mutation($id:ID!){ ${op}(input:{threadId:$id}){ thread{ isResolved } } }`, "-F", `id=${info.thread}`], this.p.root, this.p.on);
        info.resolved = !info.resolved; this.shown.delete(th.id);
        invalidate(`threads:${this.slug}:${this.p.number}`);
      } catch (e) { notify({ title: "Couldn't change thread", body: String(e.message).slice(0, 300), level: "error" }); }
      finally { this.busy = false; cx.notify(); }
    });
  }

  // Pending comments for this PR, kept until the review is submitted or discarded.
  pendingKey() { return `devkit.review.${this.slug ?? this.p.root}#${this.p.number}`; }
  get pending() { return shared(this.pendingKey()) ?? []; }
  set pending(list) { setShared(this.pendingKey(), list.length ? list : null); }

  addPending(cx) {
    const body = this.draftInput.value().trim(), d = this.draft;
    if (!body || !d) return;
    this.pending = [...this.pending, { ...d, body, at: Date.now() }];
    this.draft = null; this.draftInput.set_value(""); cx.notify();
  }

  async api(args, root = this.p.root, on = this.p.on) {
    const r = await gh(root, args, on);
    if (!r.ok) throw new Error(r.err || "gh failed");
    return r;
  }

  postDraft(cx) {
    const body = this.draftInput.value().trim(), d = this.draft;
    if (!body || !d || this.busy) return;
    this.busy = true; cx.notify();
    cx.spawn(async (cx) => {
      try {
        await this.api(["api", "-X", "POST", `${this.base}/pulls/${this.p.number}/comments`, "-f", `body=${body}`, "-f", `commit_id=${this.head}`,
          "-f", `path=${d.path}`, "-F", `line=${d.line}`, "-f", `side=${d.side}`]);
        this.draft = null; this.draftInput.set_value(""); this.load(cx, true);
      } catch (e) { notify({ title: "Comment not posted", body: String(e.message).slice(0, 300), level: "error" }); }
      finally { this.busy = false; cx.notify(); }
    });
  }

  postReply(cx) {
    const body = this.replyInput.value().trim(), id = this.replyTo;
    if (!body || !id || this.busy) return;
    this.busy = true; cx.notify();
    cx.spawn(async (cx) => {
      try {
        await this.api(["api", "-X", "POST", `${this.base}/pulls/${this.p.number}/comments/${id}/replies`, "-f", `body=${body}`]);
        this.replyTo = null; this.replyInput.set_value(""); this.load(cx, true);
      } catch (e) { notify({ title: "Reply not posted", body: String(e.message).slice(0, 300), level: "error" }); }
      finally { this.busy = false; cx.notify(); }
    });
  }

  submit(kind, cx, done) {
    const body = this.reviewInput.value().trim(), pending = this.pending;
    if (kind === "request-changes" && !body) return notify({ title: "Add a summary", body: "Request changes needs a review summary.", level: "warning" });
    if (kind === "comment" && !body && !pending.length) return notify({ title: "Nothing to submit", body: "Add a summary or some line comments first.", level: "warning" });
    this.busy = true; cx.notify();
    cx.spawn(async (cx) => {
      try {
        if (pending.length && this.slug) {
          // One review with every pending comment. The body is JSON, so it goes through a file.
          const event = { approve: "APPROVE", "request-changes": "REQUEST_CHANGES", comment: "COMMENT" }[kind];
          const json = JSON.stringify({ commit_id: this.head, event, ...(body ? { body } : {}),
            comments: pending.map((c) => ({ path: c.path, line: c.line, side: c.side, body: c.body })) });
          const path = `repos/${this.slug}/pulls/${this.p.number}/reviews`;
          if (this.p.on) {
            // gh runs on a remote (Unix) machine, where a local file doesn't exist: pipe the JSON in.
            const r = await sh("sh", ["-c", 'printf %s "$1" | gh api -X POST "$2" --input -', "sh", json, path], { on: this.p.on, timeout: 60000 });
            if (!r.ok) throw new Error(r.err || "gh api failed");
          } else {
            const file = `${appHome()}/.devkit-review.json`;
            await writeTextFile(file, json, await readTextFile(file));
            await this.api(["api", "-X", "POST", path, "--input", file], this.p.root, this.p.on);
          }
          this.pending = [];
          this.load(cx, true);
        } else {
          await this.api(["pr", "review", String(this.p.number), ...this.R, `--${kind}`, ...(body ? ["--body", body] : [])]);
        }
        this.reviewInput.set_value("");
        notify({ title: kind === "approve" ? "Approved" : kind === "request-changes" ? "Changes requested" : "Review submitted", body: `#${this.p.number}`, level: "success", timeout: 3000 });
        done?.(cx);
      } catch (e) { notify({ title: "Review not submitted", body: String(e.message).slice(0, 300), level: "error" }); }
      finally { this.busy = false; cx.notify(); }
    });
  }

  pendingBox(c, t) {
    return v_flex().mx(10).my(4).rounded(8).border_1().border_color(t.working + "88").bg(t.background).overflow_hidden()
      .child(h_flex().px(10).h(24).gap(6).items_center().bg(t.working + "18").text_size(10.5).text_color(t.dim)
        .child(pill("pending", t.working)).child(div().flex_1().child("Sent with your review"))
        .child(div().id(`rv-pend-rm-${c.k}`).cursor_pointer().text_color(t.blocked).hover((s) => s.text_color(t.foreground))
          .on_click((_e, cx) => { this.pending = this.pending.filter((_x, i) => i !== c.k); cx.notify(); }).child("Remove")))
      .child(div().px(10).py(8).child(markdown(`rv-pend-${c.k}-${c.at}`, c.body, { size: 12 })));
  }

  composer(id, state, focused, label, onSend, onCancel, extra) {
    const t = theme();
    return h_flex().id(id).gap(6).items_center().px(10).py(6).bg(t.surface)
      .child(div().flex_1().min_w(0).h(28).px(8).flex().items_center().rounded(6).border_1().border_color(focused ? t.accent : t.border).bg(t.background).cursor_text()
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(Input.new(state).h_full().w_full().text_size(12).text_color(t.foreground)))
      .child(button(`${id}-send`, this.busy ? "Posting…" : label, (_e, cx) => onSend(cx), { primary: true, disabled: this.busy }))
      .when(Boolean(extra), (e) => e.child(extra))
      .when(Boolean(onCancel), (e) => e.child(button(`${id}-cancel`, "Cancel", (_e, cx) => onCancel(cx))));
  }

  thread(th, t) {
    const info = this.resolved.get(th.id), resolved = Boolean(info?.resolved);
    if (resolved && !this.shown.has(th.id)) {
      return h_flex().id(`rv-res-${th.id}`).mx(10).my(4).px(10).h(26).gap(6).items_center().rounded(6).border_1().border_color(t.border).bg(t.surface)
        .text_size(11).text_color(t.dim).cursor_pointer().hover((s) => s.text_color(t.foreground))
        .on_click((_e, cx) => { this.shown.add(th.id); cx.notify(); })
        .child(svg(icon("check")).size(11).text_color(t.done))
        .child(div().flex_1().min_w(0).truncate().child(`Resolved · ${th.comments[0]?.author ?? ""}: ${(th.comments[0]?.body ?? "").replace(/\s+/g, " ")}`))
        .child(`${th.comments.length} comment${th.comments.length === 1 ? "" : "s"}`);
    }
    return v_flex().mx(10).my(6).rounded(8).border_1().border_color(th.outdated || resolved ? t.border : t.accent + "66").bg(t.background).overflow_hidden()
      .child(h_flex().px(10).h(26).gap(6).items_center().bg(t.surface).border_b(1).border_color(t.border).text_size(10.5).text_color(t.dim)
        .child(div().flex_1().child(th.outdated ? `Outdated · was line ${th.original ?? "?"}` : resolved ? "Resolved" : "Thread"))
        .when(resolved, (e) => e.child(div().id(`rv-hide-${th.id}`).cursor_pointer().hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => { this.shown.delete(th.id); cx.notify(); }).child("Hide")))
        .when(Boolean(info), (e) => e.child(div().id(`rv-resolve-${th.id}`).cursor_pointer().text_color(t.accent).hover((s) => s.text_color(t.foreground))
          .on_click((_e, cx) => this.toggleResolved(th, cx)).child(resolved ? "Unresolve" : "Resolve"))))
      .children(th.comments.map((c, i) => v_flex().px(10).py(8).gap(4).when(i > 0, (e) => e.border_t(1).border_color(t.border))
        .child(h_flex().gap(6).text_size(11).child(div().font_semibold().child(c.author ?? "")).child(div().text_color(t.dim).child(ago(c.at))))
        .child(markdown(`rv-c-${c.id}`, c.body ?? "", { size: 12 }))))
      .child(this.replyTo === th.id
        ? this.composer(`rv-reply-${th.id}`, this.replyInput, this.typingReply, "Reply", (cx) => this.postReply(cx), (cx) => { this.replyTo = null; cx.notify(); })
        : div().id(`rv-replybtn-${th.id}`).px(10).py(5).border_t(1).border_color(t.border).text_size(11).text_color(t.accent).cursor_pointer()
          .hover((s) => s.bg(t.hover)).on_click((_e, cx) => { this.replyTo = th.id; this.replyInput.set_value(""); this.replyInput.focus(); cx.notify(); }).child("Reply…"));
  }

  rows(file, t) {
    const size = Number(settings().font_size) || 13, h = Math.ceil(size * 1.7), font = settings().font_family ?? "JetBrains Mono";
    const threads = this.threads.get(file.path) ?? [], placed = new Set(), out = [];
    const pending = this.pending.map((c, k) => ({ ...c, k })).filter((c) => c.path === file.path);
    const at = (side, line) => threads.filter((th) => !th.outdated && th.side === side && th.line === line);
    const rows = file.rows.slice(0, MAX_ROWS);
    rows.forEach((r, i) => {
      if (r.kind === "@") { out.push(div().h(h).px(10).flex().items_center().bg(t.accent + "14").text_color(t.accent).font_family(font).text_size(size).truncate().child(r.text)); return; }
      if (!r.kind) { out.push(div().h(h).px(10).text_color(t.dim).text_size(12).child(r.text)); return; }
      const side = r.kind === "-" ? "LEFT" : "RIGHT", line = r.kind === "-" ? r.old : r.new;
      const isDraft = this.draft?.path === file.path && this.draft.side === side && this.draft.line === line;
      const bg = r.kind === "+" ? t.ansi2 + "22" : r.kind === "-" ? t.ansi1 + "22" : null;
      out.push(h_flex().id(`rv-${i}`).h(h).w_full().flex_none().items_center().font_family(font).text_size(size).cursor_pointer()
        .when(Boolean(bg), (e) => e.bg(bg)).when(isDraft, (e) => e.bg(t.accent + "33")).hover((s) => s.bg(t.accent + "22"))
        .on_click((_e, cx) => { this.draft = isDraft ? null : { path: file.path, side, line }; this.draftInput.set_value(""); if (this.draft) this.draftInput.focus(); cx.notify(); })
        .child(div().w(40).flex_none().pr(6).text_right().text_color(t.dim).child(r.old == null ? "" : String(r.old)))
        .child(div().w(40).flex_none().pr(6).text_right().text_color(t.dim).child(r.new == null ? "" : String(r.new)))
        .child(div().w(16).flex_none().text_center().text_color(r.kind === "+" ? t.ansi2 : r.kind === "-" ? t.ansi1 : t.dim).child(r.kind === " " ? "" : r.kind))
        .child(div().flex_1().min_w(0).truncate().child(r.text)));
      for (const th of at(side, line)) { placed.add(th); out.push(this.thread(th, t)); }
      if (r.kind === " ") for (const th of at("LEFT", r.old)) if (!placed.has(th)) { placed.add(th); out.push(this.thread(th, t)); }
      if (isDraft) out.push(div().mx(10).my(4).rounded(8).border_1().border_color(t.accent).overflow_hidden()
        .child(div().px(10).py(4).text_size(10.5).text_color(t.dim).bg(t.surface).child(`Comment on ${file.path}:${line}${side === "LEFT" ? " (old)" : ""}`))
        .child(this.composer("rv-draft", this.draftInput, this.typingDraft, "Add to review", (cx) => this.addPending(cx), (cx) => { this.draft = null; cx.notify(); },
          button("rv-draft-now", "Comment now", (_e, cx) => this.postDraft(cx), { disabled: this.busy }))));
      for (const c of pending) if (c.side === side && c.line === line) out.push(this.pendingBox(c, t));
    });
    if (file.rows.length > MAX_ROWS) out.push(div().p(10).text_size(11).text_color(t.dim).child(`Showing the first ${MAX_ROWS} lines.`));
    const rest = threads.filter((th) => !placed.has(th));
    if (rest.length) out.push(div().px(12).pt(10).text_size(11).font_semibold().text_color(t.dim).child("Outdated or off-diff comments"), ...rest.map((th) => this.thread(th, t)));
    return out;
  }

  render(_cx, done) {
    const t = theme(), files = this.files ?? [], file = files.find((f) => f.path === this.selected);
    const count = (path) => (this.threads.get(path) ?? []).length + this.pending.filter((c) => c.path === path).length;
    const pend = this.pending.length;
    return v_flex().flex_1().min_h(0)
      .when(Boolean(this.error), (e) => e.child(errorBox(this.error)))
      .when(files.length > 0, (e) => e.child(div().flex_none().h(Math.min(files.length * 24 + 10, 150)).flex().flex_col().border_b(1).border_color(t.border).child(scrollArea("rv-files", files.map((f) =>
        h_flex().id(`rv-f-${f.path}`).h(24).flex_none().mx(6).px(8).gap(6).items_center().rounded(5).cursor_pointer().text_size(11.5)
          .when(f.path === this.selected, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => { this.selected = f.path; this.draft = null; cx.notify(); })
          .child(div().flex_1().min_w(0).truncate().child(str(f.path)))
          .when(count(f.path) > 0, (e) => e.child(h_flex().gap(3).items_center().text_color(t.accent).child(svg(icon("chat")).size(11)).child(String(count(f.path)))))
          .child(div().text_color(t.ansi2).child(`+${f.add}`)).child(div().text_color(t.ansi1).child(`−${f.del}`)))))))
      .child(file ? scrollArea("rv-diff", this.rows(file, t))
        : div().p(14).text_size(12).text_color(t.dim).child(this.loading ? "Loading diff…" : "No files changed"))
      .child(v_flex().flex_none().p(10).gap(6).border_t(1).border_color(t.border).bg(t.chrome)
        .child(h_flex().gap(6).items_center().text_size(11).text_color(t.dim)
          .child(div().flex_1().child(pend ? `${pend} pending comment${pend === 1 ? "" : "s"}: submitted with your verdict below.` : "Click a line to add a comment to your review."))
          .when(pend > 0, (e) => e.child(button("rv-discard", "Discard pending", (_e, cx) => { this.pending = []; cx.notify(); })))
          .when(this.loading, (e) => e.child(pill("loading", t.dim))))
        .child(div().h(28).px(8).flex().items_center().rounded(6).border_1().border_color(this.typingReview ? t.accent : t.border).bg(t.background).cursor_text()
          .child(Input.new(this.reviewInput).h_full().w_full().text_size(12).text_color(t.foreground)))
        .child(h_flex().gap(6).justify_end()
          .child(button("rv-comment", pend ? `Submit ${pend} comment${pend === 1 ? "" : "s"}` : "Comment", (_e, cx) => this.submit("comment", cx, done), { disabled: this.busy }))
          .child(button("rv-changes", "Request changes", (_e, cx) => this.submit("request-changes", cx, done), { disabled: this.busy }))
          .child(button("rv-approve", "Approve", (_e, cx) => this.submit("approve", cx, done), { primary: true, disabled: this.busy }))));
  }
}

// The Files tab of a PR's detail pane: its diff file by file, review comments
// inline as threads, click a line to comment on it, reply to threads, and
// submit a review. Everything goes through `gh` (its login, its permissions).
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, Input } from "gpui-base";
import { theme, settings, notify } from "herdr";
import { gh, ghJson, ago, icon, cached, invalidate } from "../lib/ctx.js";
import { parse } from "../lib/diff.js";
import { button, markdown, scrollArea, errorBox, newInput, pill } from "../lib/ui.js";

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
  constructor(p) { this.p = p; }

  init(cx) {
    this.files = null; this.selected = null; this.threads = new Map(); this.draft = null; this.replyTo = null;
    this.draftInput = newInput("Leave a comment (Markdown)", this, "typingDraft");
    this.draftInput.on("submit", (_e, cx) => this.postDraft(cx));
    this.replyInput = newInput("Reply", this, "typingReply");
    this.replyInput.on("submit", (_e, cx) => this.postReply(cx));
    this.reviewInput = newInput("Review summary (optional for Approve)", this, "typingReview");
    this.load(cx);
  }

  load(cx, force = false) {
    const { root, on, number } = this.p;
    if (force) invalidate(`review:${root}:${number}`);
    this.loading = true;
    cx.spawn(async (cx) => {
      try {
        const [diff, head, comments] = await cached(`review:${root}:${number}`, 20000, () => Promise.all([
          gh(root, ["pr", "diff", String(number), "--color=never"], on).then((r) => { if (!r.ok) throw new Error(r.err); return r.out; }),
          ghJson(root, ["pr", "view", String(number), "--json", "headRefOid"], on).then((x) => x.headRefOid),
          ghJson(root, ["api", "--paginate", `repos/{owner}/{repo}/pulls/${number}/comments`], on),
        ]));
        this.files = splitDiff(diff); this.head = head;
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

  async api(args) {
    const r = await gh(this.p.root, args, this.p.on);
    if (!r.ok) throw new Error(r.err || "gh failed");
    return r;
  }

  postDraft(cx) {
    const body = this.draftInput.value().trim(), d = this.draft;
    if (!body || !d || this.busy) return;
    this.busy = true; cx.notify();
    cx.spawn(async (cx) => {
      try {
        await this.api(["api", "-X", "POST", `repos/{owner}/{repo}/pulls/${this.p.number}/comments`, "-f", `body=${body}`, "-f", `commit_id=${this.head}`,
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
        await this.api(["api", "-X", "POST", `repos/{owner}/{repo}/pulls/${this.p.number}/comments/${id}/replies`, "-f", `body=${body}`]);
        this.replyTo = null; this.replyInput.set_value(""); this.load(cx, true);
      } catch (e) { notify({ title: "Reply not posted", body: String(e.message).slice(0, 300), level: "error" }); }
      finally { this.busy = false; cx.notify(); }
    });
  }

  submit(kind, cx, done) {
    const body = this.reviewInput.value().trim();
    if (kind !== "approve" && !body) return notify({ title: "Add a summary", body: "Comment and Request changes need a review summary.", level: "warning" });
    this.busy = true; cx.notify();
    cx.spawn(async (cx) => {
      try {
        await this.api(["pr", "review", String(this.p.number), `--${kind}`, ...(body ? ["--body", body] : [])]);
        this.reviewInput.set_value("");
        notify({ title: kind === "approve" ? "Approved" : kind === "request-changes" ? "Changes requested" : "Review submitted", body: `#${this.p.number}`, level: "success", timeout: 3000 });
        done?.(cx);
      } catch (e) { notify({ title: "Review not submitted", body: String(e.message).slice(0, 300), level: "error" }); }
      finally { this.busy = false; cx.notify(); }
    });
  }

  composer(id, state, focused, label, onSend, onCancel) {
    const t = theme();
    return h_flex().id(id).gap(6).items_center().px(10).py(6).bg(t.surface)
      .child(div().flex_1().min_w(0).h(28).px(8).flex().items_center().rounded(6).border_1().border_color(focused ? t.accent : t.border).bg(t.background).cursor_text()
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(Input.new(state).h_full().w_full().text_size(12).text_color(t.foreground)))
      .child(button(`${id}-send`, this.busy ? "Posting…" : label, (_e, cx) => onSend(cx), { primary: true, disabled: this.busy }))
      .when(Boolean(onCancel), (e) => e.child(button(`${id}-cancel`, "Cancel", (_e, cx) => onCancel(cx))));
  }

  thread(th, t) {
    return v_flex().mx(10).my(6).rounded(8).border_1().border_color(th.outdated ? t.border : t.accent + "66").bg(t.background).overflow_hidden()
      .when(th.outdated, (e) => e.child(div().px(10).py(3).text_size(10.5).text_color(t.dim).bg(t.surface).child(`Outdated · was line ${th.original ?? "?"}`)))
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
        .child(this.composer("rv-draft", this.draftInput, this.typingDraft, "Comment", (cx) => this.postDraft(cx), (cx) => { this.draft = null; cx.notify(); })));
    });
    if (file.rows.length > MAX_ROWS) out.push(div().p(10).text_size(11).text_color(t.dim).child(`Showing the first ${MAX_ROWS} lines.`));
    const rest = threads.filter((th) => !placed.has(th));
    if (rest.length) out.push(div().px(12).pt(10).text_size(11).font_semibold().text_color(t.dim).child("Outdated or off-diff comments"), ...rest.map((th) => this.thread(th, t)));
    return out;
  }

  render(_cx, done) {
    const t = theme(), files = this.files ?? [], file = files.find((f) => f.path === this.selected);
    const count = (path) => (this.threads.get(path) ?? []).length;
    return v_flex().flex_1().min_h(0)
      .when(Boolean(this.error), (e) => e.child(errorBox(this.error)))
      .when(files.length > 0, (e) => e.child(div().flex_none().h(Math.min(files.length * 24 + 10, 150)).flex().flex_col().border_b(1).border_color(t.border).child(scrollArea("rv-files", files.map((f) =>
        h_flex().id(`rv-f-${f.path}`).h(24).flex_none().mx(6).px(8).gap(6).items_center().rounded(5).cursor_pointer().text_size(11.5)
          .when(f.path === this.selected, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => { this.selected = f.path; this.draft = null; cx.notify(); })
          .child(div().flex_1().min_w(0).truncate().child(f.path))
          .when(count(f.path) > 0, (e) => e.child(h_flex().gap(3).items_center().text_color(t.accent).child(svg(icon("chat")).size(11)).child(String(count(f.path)))))
          .child(div().text_color(t.ansi2).child(`+${f.add}`)).child(div().text_color(t.ansi1).child(`−${f.del}`)))))))
      .child(file ? scrollArea("rv-diff", this.rows(file, t))
        : div().p(14).text_size(12).text_color(t.dim).child(this.loading ? "Loading diff…" : "No files changed"))
      .child(v_flex().flex_none().p(10).gap(6).border_t(1).border_color(t.border).bg(t.chrome)
        .child(h_flex().gap(6).items_center().text_size(11).text_color(t.dim)
          .child(div().flex_1().child("Click a line to comment. Comments post immediately; the review below adds a verdict."))
          .when(this.loading, (e) => e.child(pill("loading", t.dim))))
        .child(div().h(28).px(8).flex().items_center().rounded(6).border_1().border_color(this.typingReview ? t.accent : t.border).bg(t.background).cursor_text()
          .child(Input.new(this.reviewInput).h_full().w_full().text_size(12).text_color(t.foreground)))
        .child(h_flex().gap(6).justify_end()
          .child(button("rv-comment", "Comment", (_e, cx) => this.submit("comment", cx, done), { disabled: this.busy }))
          .child(button("rv-changes", "Request changes", (_e, cx) => this.submit("request-changes", cx, done), { disabled: this.busy }))
          .child(button("rv-approve", "Approve", (_e, cx) => this.submit("approve", cx, done), { primary: true, disabled: this.busy }))));
  }
}

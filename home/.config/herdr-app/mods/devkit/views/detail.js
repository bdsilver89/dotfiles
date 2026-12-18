// An issue or PR as a pane, rendered as Markdown: description, then comments
// (and reviews for PRs). props: { source: "github" | "linear" | "jira",
// kind: "pr" | "issue", root, on, number, uid, key, title, url, body }.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, window, home } from "../lib/host.js";
import { ago, icon, openUrl, invalidate, ghHost } from "../lib/ctx.js";
import { threadOf } from "../lib/github.js";
import { linearComments, jiraComments } from "../lib/trackers.js";
import { header, iconButton, markdown, scrollArea, errorBox, pill, segmented, str } from "../lib/ui.js";
import PrReview from "./review.js";
import PrChecks from "./checks.js";

const REVIEW = { APPROVED: "approved", CHANGES_REQUESTED: "requested changes", COMMENTED: "reviewed", DISMISSED: "review dismissed" };

export default class Detail {
  init(p, cx) {
    this.p = p; this.item = { title: p.title, body: p.body ?? "", url: p.url, entries: [] }; this.tab = ["files", "checks"].includes(p.tab) ? p.tab : "conversation";
    if (p.source === "github" && p.kind === "pr") {
      this.review = new PrReview(p); this.review.init(cx);
      this.checks = new PrChecks(p); this.checks.init(cx);
    }
    this.load(cx);
    this.timer = cx.timer.every(60000, (cx) => { if (window()?.visible !== false) this.load(cx, true); });
  }

  // Also used when the Work drawer swaps items: stop this copy's refreshes.
  close() { this.timer?.cancel(); this.checks?.close(); }

  load(cx, force = false) {
    if (this.loading) return;
    this.loading = true;
    const p = this.p;
    cx.spawn(async (cx) => {
      try {
        if (p.source === "github") {
          // No checkout given (opened by slug): run gh wherever it's logged in.
          const where = p.root ? { cwd: p.root, on: p.on ?? null } : await ghHost();
          const repo = { root: where.cwd, on: where.on, slug: p.slug };
          if (force) invalidate(`thread:${p.slug ?? p.root}:${p.kind}:${p.number}`);
          const d = await threadOf(repo, p.kind, p.number);
          const entries = [
            ...(d.comments ?? []).map((c) => ({ author: c.author?.login, at: c.createdAt, body: c.body })),
            ...(d.reviews ?? []).filter((r) => r.body || r.state !== "COMMENTED")
              .map((r) => ({ author: r.author?.login, at: r.submittedAt, body: r.body, badge: REVIEW[r.state] ?? r.state.toLowerCase(), state: r.state })),
          ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
          this.item = { title: d.title, body: d.body, url: d.url, author: d.author?.login, at: d.createdAt,
            state: d.isDraft ? "draft" : (d.stateReason === "NOT_PLANNED" ? "not planned" : d.state.toLowerCase()),
            meta: p.kind === "pr" ? `${d.headRefName} → ${d.baseRefName} · +${d.additions} −${d.deletions}` : (d.labels ?? []).map((l) => l.name).join(", "),
            entries };
        } else {
          const entries = p.source === "linear" ? await linearComments(p.uid) : await jiraComments(p.key);
          this.item = { ...this.item, entries };
        }
        this.error = null;
      } catch (e) { this.error = String(e?.message ?? e).slice(0, 300); }
      finally { this.loading = false; cx.notify(); }
    });
  }

  entry(e, i, t) {
    const color = e.state === "APPROVED" ? t.done : e.state === "CHANGES_REQUESTED" ? t.blocked : t.muted;
    return v_flex().mx(14).mt(10).rounded(8).border_1().border_color(t.border).overflow_hidden()
      .child(h_flex().px(12).h(30).gap(8).items_center().bg(t.surface).border_b(1).border_color(t.border).text_size(11.5)
        .child(div().font_semibold().child(e.author ?? "someone"))
        .when(Boolean(e.badge), (el) => el.child(pill(e.badge, color)))
        .child(div().flex_1()).child(div().text_color(t.dim).child(ago(e.at))))
      .child(div().px(12).py(10).child(e.body ? markdown(`dt-c-${i}`, e.body) : div().text_size(11.5).text_color(t.dim).child("No comment.")));
  }

  render(_cx) {
    const t = theme(), p = this.p, it = this.item;
    const ref = p.source === "github" ? `${p.slug ? p.slug.split("/")[1] : ""}#${p.number}` : p.key;
    const stateColor = it.state === "merged" ? t.ansi5 : it.state === "closed" || it.state === "not planned" ? t.blocked : it.state === "draft" ? t.dim : t.done;
    return v_flex().size_full().min_h(0).bg(t.background).text_color(t.foreground)
      .child(header(ref,
        iconButton("dt-web", "external", "Open in browser", () => openUrl(it.url)),
        iconButton("dt-refresh", "refresh", "Refresh", (_e, cx) => { this.load(cx, true); this.review?.load(cx, true); this.checks?.load(cx, true); }, { busy: this.loading })))
      .when(Boolean(this.review), (e) => e.child(segmented("dt-tab", [{ id: "conversation", label: "Conversation", count: it.entries.length },
        { id: "files", label: "Files", count: this.review.files?.length ?? null },
        { id: "checks", label: this.checks.failing() ? `Checks · ${this.checks.failing()} failing` : "Checks", count: this.checks.checks?.length ?? null }], this.tab, (v, cx) => { this.tab = v; cx.notify(); })))
      .when(this.tab === "files" && Boolean(this.review), (e) => e.child(this.review.render(_cx, (cx) => this.load(cx, true))))
      .when(this.tab === "checks" && Boolean(this.checks), (e) => e.child(this.checks.render(_cx)))
      .when(this.tab === "conversation" || !this.review, (e) => e.child(scrollArea("dt-body", [
        v_flex().px(14).pt(12).gap(6)
          .child(div().text_size(16).font_semibold().child(it.title ?? ""))
          .child(h_flex().gap(8).items_center().text_size(11.5).text_color(t.dim)
            .when(Boolean(it.state), (e) => e.child(pill(it.state, stateColor)))
            .when(Boolean(it.author), (e) => e.child(`${it.author} opened ${ago(it.at)} ago`))
            .when(Boolean(it.meta), (e) => e.child(div().truncate().child(str(it.meta))))),
        div().mx(14).mt(12).pb(12).border_b(1).border_color(t.border).child(markdown("dt-body-md", it.body ?? "", { size: 13 })),
        this.error ? errorBox(this.error) : null,
        h_flex().px(14).pt(12).gap(6).items_center().text_size(11.5).font_semibold().text_color(t.dim)
          .child(svg(icon("chat")).size(12)).child(`${it.entries.length} ${it.entries.length === 1 ? "comment" : "comments"}`),
        ...it.entries.map((e, i) => this.entry(e, i, t)),
        div().h(16),
      ].filter(Boolean))));
  }
}

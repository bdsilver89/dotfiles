// The inbox panel: what needs you across all repos and trackers, grouped.
// Rows open their details (any repo, no checkout needed), a review, the
// agent already on them, or start one in a local checkout when there is one.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, window, shared } from "../lib/host.js";
import { openUrl, ago, icon } from "../lib/ctx.js";
import { fetchInbox, isNew, markSeen, attention, markNotificationRead, localRepo } from "../lib/inbox.js";
import { workOn, goTo, workBadge, linkKey } from "../lib/links.js";
import { startWork, slug as slugify } from "../lib/work.js";
import { header, iconButton, button, pill, empty, errorBox, scrollArea, checkColor, filterRow } from "../lib/ui.js";
import { openDetail } from "./prs.js";

const SECTIONS = [["review", "Needs your review"], ["mine", "Your pull requests"], ["assigned", "Assigned to you"], ["notifications", "Notifications"]];

export default class Inbox {
  init(_p, cx) {
    this.items = null; this.expanded = null; this.show = "all"; this.local = {};
    this.load(cx);
    cx.timer.every(60000, (cx) => { if (window()?.visible !== false) this.load(cx); });
  }

  load(cx, force = false) {
    if (this.loading) return;
    this.loading = true;
    cx.spawn(async (cx) => {
      try { this.items = await fetchInbox(force); this.error = null; }
      catch (e) { this.error = String(e?.message ?? e).slice(0, 300); }
      finally { this.loading = false; cx.notify(); }
    });
  }

  expand(i, cx) {
    this.expanded = this.expanded === i.id ? null : i.id;
    if (this.expanded) {
      markSeen([i]);
      if (i.source === "github" && !(i.slug in this.local)) cx.spawn(async (cx) => { this.local[i.slug] = await localRepo(i.slug); cx.notify(); });
    }
    cx.notify();
  }

  detail(i, tab) {
    if (i.source === "github") openDetail({ source: "github", kind: i.kind === "pr" ? "pr" : "issue", tab, slug: i.slug, number: i.number, title: i.title, url: i.url });
    else openDetail({ source: i.source, kind: "issue", key: i.key, uid: i.uid, title: i.title, url: i.url, body: i.body });
  }

  linkOf(i) { return linkKey(i.kind === "pr" ? "pr" : i.source === "github" ? "github" : i.source, i.source === "github" ? `${i.slug}#${i.number}` : i.key); }

  // Issues only: a worktree in the local checkout, same branch naming as the Issues panel.
  start(i, repo) {
    const ref = i.source === "github" ? `#${i.number}` : i.key;
    const branch = i.branch ?? `${i.number ?? String(i.key ?? "issue").toLowerCase()}-${slugify(i.title, 40)}`;
    const task = `Work on ${ref}: "${i.title}" (${i.url}). Read the details first, plan the change, implement it with tests, and commit on this branch. Do not push.`;
    startWork({ repo, branch, task, link: this.linkOf(i), name: `${i.repo} ${ref}`.slice(0, 40) });
  }

  row(i, t) {
    const open = this.expanded === i.id, fresh = isNew(i), local = this.local[i.slug];
    const work = workOn({ key: this.linkOf(i), branch: i.branch ?? null });
    const glyph = i.kind === "pr" ? (i.draft ? "pr-draft" : "pr") : i.kind === "issue" ? "issue" : "chat";
    const whyColor = i.why === "ready to merge" ? t.done : i.needs ? t.blocked : t.muted;
    return v_flex().id(`ib-${i.id}`).flex_none().mx(6).px(8).py(7).gap(4).rounded(7).cursor_pointer()
      .when(open, (e) => e.bg(t.selected)).hover((s) => s.bg(open ? t.selected : t.hover))
      .on_click((_e, cx) => this.expand(i, cx))
      .child(h_flex().gap(7).items_center()
        .child(div().w(6).flex_none().child(fresh ? div().size(6).rounded(3).bg(t.accent) : div()))
        .child(svg(icon(glyph)).size(13).flex_none().text_color(i.kind === "pr" ? t.done : t.muted))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).when(fresh, (e) => e.font_semibold()).child(i.title ?? ""))
        .when(i.checks && i.checks !== "none", (e) => e.child(svg(icon(i.checks === "pass" ? "check" : i.checks === "fail" ? "x" : "dot")).size(12).flex_none().text_color(checkColor(i.checks)))))
      .child(h_flex().gap(6).pl(26).items_center().text_size(11).text_color(t.dim)
        .child(div().text_color(t.muted).child(i.repo ?? ""))
        .child(i.source === "github" ? `#${i.number ?? ""}` : i.key ?? "")
        .when(Boolean(i.why), (e) => e.child(pill(i.why, whyColor)))
        .child(div().flex_1())
        .when(Boolean(work), (e) => e.child(workBadge(work)))
        .child(ago(i.updatedAt)))
      .when(open, (e) => e.child(h_flex().pl(26).pt(4).gap(5).flex_wrap()
        .when(Boolean(work), (e) => e.child(button(`ib-go-${i.id}`, work?.agent ? "Go to agent" : "Go to space", () => goTo(work), { glyph: "agent", primary: true })))
        .when(i.kind === "pr", (e) => e.child(button(`ib-rv-${i.id}`, "Review here", () => this.detail(i, "files"), { glyph: "diff", primary: !work })))
        .when(i.kind !== "other", (e) => e.child(button(`ib-dt-${i.id}`, "Details", () => this.detail(i), { glyph: "detail" })))
        .child(button(`ib-web-${i.id}`, "Open", () => openUrl(i.url), { glyph: "external" }))
        .when(Boolean(local) && i.kind === "issue" && !work, (e) => e.child(button(`ib-start-${i.id}`, "Start in worktree", () => this.start(i, local), { glyph: "agent" })))
        .when(Boolean(i.note), (e) => e.child(button(`ib-read-${i.id}`, "Mark read", (_e, cx) => cx.spawn(async (cx) => { await markNotificationRead(i.note); this.load(cx, true); }), { glyph: "check" })))));
  }

  render(_cx) {
    const t = theme(), all = this.items ?? [], need = attention(all);
    const items = this.show === "attention" ? need : all;
    const blocks = SECTIONS.flatMap(([id, label]) => {
      const list = items.filter((i) => i.section === id);
      if (!list.length) return [];
      return [h_flex().flex_none().px(14).pt(10).pb(2).gap(6).text_size(10.5).font_semibold().text_color(t.dim)
        .child(label.toUpperCase()).child(div().font_medium().child(String(list.length))), ...list.map((i) => this.row(i, t))];
    });
    return v_flex().size_full().min_h(0).text_color(t.foreground)
      .child(header("Inbox",
        need.some(isNew) ? button("ib-seen", "Mark all seen", (_e, cx) => { markSeen(all); cx.notify(); }) : null,
        iconButton("ib-refresh", "refresh", "Refresh", (_e, cx) => this.load(cx, true), { busy: this.loading })))
      .child(div().pt(8).child(filterRow("ib-show", [["all", `Everything ${all.length}`], ["attention", `Needs you ${need.length}`]], this.show, (v, cx) => { this.show = v; cx.notify(); })))
      .when(Boolean(this.error), (e) => e.child(errorBox(this.error)))
      .child(blocks.length ? scrollArea("ib-list", blocks)
        : empty(this.items === null ? "Loading your inbox…" : this.show === "attention" ? "Nothing needs you right now." : "Inbox zero."));
  }
}

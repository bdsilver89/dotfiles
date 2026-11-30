// Pull requests for the focused repo: yours, waiting on your review, or all,
// open, merged or closed. Expanding one renders its description; Details opens
// the whole conversation in a pane. Open ones check out into a worktree or hand
// an agent a review / address-comments / fix-CI task there.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, window, run } from "../lib/host.js";
import { location, locationKey, repoInfo, openUrl, openTerminal, pagedArgv, ago, icon, invalidate, sh } from "../lib/ctx.js";
import { listPrs, currentPr } from "../lib/github.js";
import { startWork, worktreeBranches } from "../lib/work.js";
import { workOn, goTo, workBadge, linkKey } from "../lib/links.js";
import { installedAgents, agentPicker } from "../lib/agents.js";
import { confirmThen } from "../lib/confirm.js";
import { header, iconButton, segmented, button, pill, empty, errorBox, scrollArea, checkColor, rollup, markdown, filterRow, str } from "../lib/ui.js";

const FILTERS = [{ id: "mine", label: "Mine" }, { id: "review", label: "Review" }, { id: "all", label: "All" }];
const STATES = [["open", "Open"], ["merged", "Merged"], ["closed", "Closed"], ["all", "Any state"]];

// Names of a PR's failing checks, from statusCheckRollup (check runs or commit statuses).
const failingNames = (pr) => (pr.statusCheckRollup ?? [])
  .filter((c) => ["FAILURE", "ERROR", "TIMED_OUT", "STARTUP_FAILURE", "ACTION_REQUIRED"].includes(String(c.conclusion || c.state || "").toUpperCase()))
  .map((c) => c.name || c.context || "check");

// Shared with the detail pane and issues: opens an item's conversation beside the terminals.
export function openDetail(props) {
  run("pane.split", { direction: "right", mod: "devkit", props: { view: "detail", ...props } });
}

const TASKS = {
  review: (pr) => `Review pull request #${pr.number} "${pr.title}" (${pr.url}). Read it with \`gh pr view ${pr.number}\` and \`gh pr diff ${pr.number}\`. List concrete problems ordered by severity, with file:line references. Do not push or comment on GitHub.`,
  comments: (pr) => `Address the review comments on pull request #${pr.number} "${pr.title}" (${pr.url}). Read them with \`gh pr view ${pr.number} --comments\` and \`gh api repos/{owner}/{repo}/pulls/${pr.number}/comments\`. Make the requested changes, commit them, and summarize what you changed per comment. Do not push.`,
  ci: (pr) => `CI is failing on pull request #${pr.number} "${pr.title}" (${pr.url}). Inspect it with \`gh pr checks ${pr.number}\` and \`gh run view <run-id> --log-failed\`, find the root cause, fix it, and commit. Do not push.`,
};

export default class Prs {
  init(_p, cx) {
    this.filter = "mine"; this.state = "open"; this.items = null; this.key = null; this.expanded = null; this.worktrees = new Map(); this.agents = [];
    cx.timer.every(60000, (cx) => { if (window()?.visible !== false) this.load(cx); });
  }

  load(cx, force = false) {
    const key = this.keyNow(), { cwd, on } = location();
    if (key !== this.key) { this.key = key; this.items = null; this.error = null; }
    if (this.loading === key && !force) return;
    this.loading = key;
    cx.spawn(async (cx) => {
      try {
        const repo = await repoInfo(cwd, on);
        if (this.key !== key) return;
        this.repo = repo;
        if (!repo?.slug) { this.items = []; this.error = repo ? "No GitHub remote named origin" : null; return; }
        if (force) invalidate(`prs:${repo.root}`);
        const [items, current, worktrees, agents] = await Promise.all([listPrs(repo, this.filter, this.state), currentPr(repo).catch(() => null),
          worktreeBranches(repo).catch(() => new Map()), installedAgents(on).catch(() => [])]);
        if (this.key !== key) return;
        this.items = items; this.current = current?.number ?? null; this.error = null; this.worktrees = worktrees; this.agents = agents;
      } catch (e) { if (this.key === key) this.error = String(e?.message ?? e).slice(0, 400); }
      finally { if (this.loading === key) this.loading = false; cx.notify(); }
    });
  }

  keyNow() { return `${locationKey()}|${this.filter}|${this.state}`; }

  start(pr, kind) {
    const task = kind ? TASKS[kind](pr) : undefined;
    startWork({ repo: this.repo, branch: pr.headRefName, pr: pr.number, task, link: this.link(pr), name: `#${pr.number} ${kind ?? pr.headRefName}`.slice(0, 40) });
  }

  link(pr) { return linkKey("pr", `${this.repo.slug}#${pr.number}`); }
  work(pr) { return workOn({ key: this.link(pr), branch: pr.headRefName, on: this.repo?.on }); }

  // Worktrees whose PRs are merged or closed, excluding the main checkout.
  stale(items = this.items ?? []) {
    return items.filter((pr) => pr.state !== "OPEN" && this.worktrees.has(pr.headRefName) && this.worktrees.get(pr.headRefName) !== this.repo?.main);
  }

  cleanup(prs) {
    const list = prs.map((pr) => `#${pr.number} ${pr.headRefName}`).join(", ");
    confirmThen(prs.length === 1 ? "Remove this worktree?" : `Remove ${prs.length} worktrees?`,
      `${list}. Closes their spaces (ending any agents there), removes the checkouts, and deletes branches git sees as merged. Checkouts with uncommitted changes are skipped.`,
      { type: "remove-worktrees", repo: this.repo, branches: prs.map((pr) => pr.headRefName) });
  }

  row(pr, t) {
    const open = this.expanded === pr.number, checks = rollup(pr.statusCheckRollup), live = pr.state === "OPEN";
    const glyph = pr.state === "MERGED" ? "pr-merged" : pr.state === "CLOSED" ? "pr-closed" : pr.isDraft ? "pr-draft" : "pr";
    const glyphColor = pr.state === "MERGED" ? t.ansi5 : pr.state === "CLOSED" ? t.blocked : pr.isDraft ? t.dim : t.done;
    const work = this.work(pr), hasTree = this.worktrees.has(pr.headRefName) && this.worktrees.get(pr.headRefName) !== this.repo?.main;
    const review = pr.reviewDecision === "APPROVED" ? "approved" : pr.reviewDecision === "CHANGES_REQUESTED" ? "changes" : pr.reviewDecision === "REVIEW_REQUIRED" ? "review" : null;
    return v_flex().id(`pr-${pr.number}`).flex_none().mx(6).px(8).py(7).gap(4).rounded(7).cursor_pointer()
      .when(open, (e) => e.bg(t.selected)).hover((s) => s.bg(open ? t.selected : t.hover))
      .on_click((_e, cx) => { this.expanded = open ? null : pr.number; cx.notify(); })
      .child(h_flex().gap(6).items_center()
        .child(svg(icon(glyph)).size(13).flex_none().text_color(glyphColor))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).child(str(pr.title)))
        .when(this.current === pr.number, (e) => e.child(pill("here", t.accent)))
        .when(checks !== "none", (e) => e.child(svg(icon(checks === "pass" ? "check" : checks === "fail" ? "x" : "dot")).size(12).flex_none().text_color(checkColor(checks)))))
      .child(h_flex().gap(6).pl(19).items_center().text_size(11).text_color(t.dim)
        .child(`#${pr.number}`).child(div().truncate().child(pr.author?.login ?? ""))
        .child(div().max_w(150).truncate().text_color(t.muted).child(str(pr.headRefName)))
        .child(div().flex_1())
        .when(Boolean(work), (e) => e.child(workBadge(work)))
        .when(Boolean(review) && live, (e) => e.child(pill(review, checkColor(pr.reviewDecision))))
        .child(div().text_color(t.ansi2).child(`+${pr.additions ?? 0}`)).child(div().text_color(t.ansi1).child(`−${pr.deletions ?? 0}`))
        .child(div().w(24).text_right().child(ago(pr.updatedAt))))
      .when(open, (e) => e
        .child(div().id(`pr-body-${pr.number}`).on_click((_e, cx) => cx.stop_propagation()).cursor_default().ml(19).mt(4).p(10).rounded(6).bg(t.background).border_1().border_color(t.border).max_h(320).overflow_hidden()
          .child(markdown(`pr-md-${pr.number}`, pr.body ?? "", { max: 3000 })))
        .when(checks === "fail", (e) => e.child(h_flex().pl(19).pt(4).gap(5).items_center().text_size(11).text_color(t.blocked)
          .child(svg(icon("x")).size(11)).child(div().flex_1().min_w(0).truncate().child(`Failing: ${failingNames(pr).join(", ")}`))))
        .when(live, (e) => e.child(div().pl(19).pt(4).child(agentPicker(`pr-ag-${pr.number}`, this.agents))))
        .child(h_flex().pl(19).pt(4).gap(5).flex_wrap()
          .when(Boolean(work), (e) => e.child(button(`pr-go-${pr.number}`, work?.agent ? "Go to agent" : "Go to space", () => goTo(work), { glyph: "agent", primary: true })))
          .when(checks !== "none", (e) => e.child(button(`pr-checks-${pr.number}`, "Checks", () => openDetail({ source: "github", kind: "pr", tab: "checks", root: this.repo.root, on: this.repo.on, number: pr.number, title: pr.title, url: pr.url, body: pr.body }), { glyph: "ci", primary: checks === "fail" && !work })))
          .child(button(`pr-detail-${pr.number}`, "Details", () => openDetail({ source: "github", kind: "pr", root: this.repo.root, on: this.repo.on, number: pr.number, title: pr.title, url: pr.url, body: pr.body }), { glyph: "detail", primary: !live }))
          .when(live, (e) => e.child(button(`pr-rv-${pr.number}`, "Review here", () => openDetail({ source: "github", kind: "pr", tab: "files", root: this.repo.root, on: this.repo.on, number: pr.number, title: pr.title, url: pr.url, body: pr.body }), { glyph: "diff" })))
          .child(button(`pr-web-${pr.number}`, "Open", () => openUrl(pr.url), { glyph: "external" }))
          .child(button(`pr-diff-${pr.number}`, "Diff", () => openTerminal(pagedArgv(`gh pr diff ${pr.number} --color=always`), this.repo.root), { glyph: "diff" }))
          .when(live, (e) => e
            .child(button(`pr-wt-${pr.number}`, "Worktree", () => this.start(pr), { glyph: "branch" }))
            .child(button(`pr-review-${pr.number}`, "Agent review", () => this.start(pr, "review"), { glyph: "agent", primary: !work }))
            .child(button(`pr-comments-${pr.number}`, "Address comments", () => this.start(pr, "comments"), { glyph: "agent" }))
            .when(checks === "fail", (e) => e.child(button(`pr-ci-${pr.number}`, "Fix CI", () => this.start(pr, "ci"), { glyph: "agent" }))))
          .when(!live && hasTree, (e) => e.child(button(`pr-rm-${pr.number}`, "Remove worktree", () => this.cleanup([pr]), { glyph: "close" })))));
  }

  render(cx) {
    if (this.keyNow() !== this.key) this.load(cx);
    const t = theme(), items = this.items ?? [], stale = this.stale(items);
    return v_flex().size_full().min_h(0).text_color(t.foreground)
      .child(header(this.repo?.slug ?? "Pull requests",
        this.repo?.slug ? iconButton("pr-new", "plus", "Create a PR for this branch (browser)", () => sh("gh", ["pr", "create", "--web"], { cwd: this.repo.root, on: this.repo.on })) : null,
        iconButton("pr-refresh", "refresh", "Refresh", (_e, cx) => this.load(cx, true), { busy: this.loading })))
      .child(segmented("pr-filter", FILTERS, this.filter, (f, cx) => { this.filter = f; this.load(cx); cx.notify(); }))
      .child(filterRow("pr-state", STATES, this.state, (s, cx) => { this.state = s; this.expanded = null; this.load(cx); cx.notify(); }))
      .when(stale.length > 0, (e) => e.child(h_flex().mx(10).mb(6).px(10).py(6).gap(8).items_center().rounded(7).bg(t.raised).text_size(11.5).text_color(t.muted)
        .child(`${stale.length} worktree${stale.length === 1 ? "" : "s"} for ${this.state === "open" ? "closed" : this.state === "all" ? "merged or closed" : this.state} PRs`)
        .child(div().flex_1()).child(button("pr-cleanup", "Clean up", () => this.cleanup(stale), { glyph: "close" }))))
      .when(Boolean(this.error), (e) => e.child(errorBox(this.error)))
      .child(items.length ? scrollArea("pr-list", items.map((pr) => this.row(pr, t)))
        : empty(this.items === null || this.loading ? "Loading pull requests…" : !this.repo ? "No repository" : "No pull requests"));
  }
}

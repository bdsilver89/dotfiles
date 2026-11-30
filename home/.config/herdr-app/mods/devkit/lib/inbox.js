// The inbox: what needs you across every repo, not just the focused one.
// Review requests, your open PRs (failing checks, changes requested, ready to
// merge), issues assigned to you (GitHub, Linear, Jira) and unread GitHub
// notifications. "New" means updated since you last looked at it.
import { home, shared, setShared, spaces, panes } from "./host.js";
import { gh, ghJson, cached, invalidate, repoInfo, ghHost } from "./ctx.js";
import { rollup } from "./ui.js";
import { linearIssues, linearReady, jiraIssues, jiraReady } from "./trackers.js";

const SEEN = "devkit.inbox.seen";
// gh runs where it's logged in: this computer, else a connected machine.
async function ghOn(args) {
  const h = await ghHost();
  return ghJson(h.cwd, args, h.on);
}

async function search(args) {
  return (await ghOn(["search", ...args])) ?? [];
}

// A notification's API URL → its page.
const htmlUrl = (api, slug) => (api ?? `https://api.github.com/repos/${slug}`)
  .replace("https://api.github.com/repos/", "https://github.com/").replace("/pulls/", "/pull/");

export function fetchInbox(force = false) {
  if (force) invalidate("inbox:");
  return cached("inbox:all", 60000, async () => {
    await ghHost();
    const fields = ["--json", "number,title,url,repository,updatedAt,isDraft,author"];
    const [review, mine, issues, notes, linear, jira] = await Promise.all([
      search(["prs", "--review-requested=@me", "--state=open", "--limit", "30", ...fields]).catch(() => []),
      search(["prs", "--author=@me", "--state=open", "--limit", "20", ...fields]).catch(() => []),
      search(["issues", "--assignee=@me", "--state=open", "--limit", "30", "--json", "number,title,url,repository,updatedAt,labels"]).catch(() => []),
      ghOn(["api", "notifications?per_page=30"]).catch(() => []),
      linearReady().then((ok) => (ok ? linearIssues("open") : [])).catch(() => []),
      jiraReady().then((ok) => (ok ? jiraIssues("open") : [])).catch(() => []),
    ]);
    // Checks and review state for your PRs, a few at a time.
    const state = new Map();
    for (let i = 0; i < mine.length; i += 5) {
      await Promise.all(mine.slice(i, i + 5).map(async (pr) => {
        const d = await ghOn(["pr", "view", String(pr.number), "-R", pr.repository.nameWithOwner, "--json", "statusCheckRollup,reviewDecision,mergeable"]).catch(() => null);
        if (d) state.set(pr.url, d);
      }));
    }
    const items = [];
    const ghItem = (x, kind, section, extra = {}) => ({
      id: x.url, kind, section, source: "github", slug: x.repository.nameWithOwner, repo: x.repository.name,
      number: x.number, title: x.title, url: x.url, updatedAt: x.updatedAt, draft: x.isDraft, author: x.author?.login, ...extra,
    });
    for (const x of review) items.push(ghItem(x, "pr", "review", { needs: true, why: "review requested" }));
    for (const x of mine) {
      const d = state.get(x.url), checks = d ? rollup(d.statusCheckRollup) : "none";
      const why = checks === "fail" ? "checks failing" : d?.reviewDecision === "CHANGES_REQUESTED" ? "changes requested"
        : d?.mergeable === "CONFLICTING" ? "merge conflict" : d?.reviewDecision === "APPROVED" && checks !== "pending" ? "ready to merge" : null;
      items.push(ghItem(x, "pr", "mine", { checks, review: d?.reviewDecision, why, needs: ["checks failing", "changes requested", "merge conflict"].includes(why) }));
    }
    for (const x of issues) if (!x.url.includes("/pull/")) items.push(ghItem(x, "issue", "assigned", { labels: (x.labels ?? []).map((l) => l.name) }));
    for (const x of linear) items.push({ ...x, id: x.url, kind: "issue", section: "assigned", source: "linear", repo: "Linear" });
    for (const x of jira) items.push({ ...x, id: x.url, kind: "issue", section: "assigned", source: "jira", repo: "Jira" });
    const known = new Set(items.map((i) => i.url));
    for (const n of notes ?? []) {
      const url = htmlUrl(n.subject?.url, n.repository?.full_name);
      if (known.has(url)) { const it = items.find((i) => i.url === url); it.note = n.id; it.why ??= n.reason.replace(/_/g, " "); it.needs = true; continue; }
      const num = Number(/\/(\d+)$/.exec(url)?.[1]) || null;
      items.push({ id: `note:${n.id}`, note: n.id, kind: n.subject?.type === "PullRequest" ? "pr" : n.subject?.type === "Issue" ? "issue" : "other",
        section: "notifications", source: "github", slug: n.repository?.full_name, repo: n.repository?.name, number: num,
        title: n.subject?.title, url, updatedAt: n.updated_at, why: n.reason.replace(/_/g, " "), needs: true });
    }
    return items;
  });
}

export function isNew(item) {
  const seen = shared(SEEN)?.[item.id];
  return !seen || Date.parse(item.updatedAt) > seen;
}

export function markSeen(items) {
  const all = { ...(shared(SEEN) ?? {}) }, now = Date.now();
  for (const i of items) all[i.id] = Math.max(Date.parse(i.updatedAt) || now, now);
  setShared(SEEN, all);
}

// What the badge counts: things that need you, or changed since you looked.
export const attention = (items) => items.filter((i) => i.needs || isNew(i));

export async function markNotificationRead(id) {
  const h = await ghHost();
  await gh(h.cwd, ["api", "-X", "PATCH", `notifications/threads/${id}`], h.on);
  invalidate("inbox:");
}

// A local checkout of `slug` among the open spaces (to start work or review in it), or null.
export async function localRepo(slug) {
  const folders = new Set();
  for (const s of spaces()) {
    if (s.machine) continue;
    const tabs = new Set(s.tabs.map((t) => t.id));
    const cwd = panes().find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
    if (cwd) folders.add(cwd);
  }
  for (const f of folders) {
    const r = await repoInfo(f, null).catch(() => null);
    if (r?.slug?.toLowerCase() === slug?.toLowerCase()) return r;
  }
  return null;
}

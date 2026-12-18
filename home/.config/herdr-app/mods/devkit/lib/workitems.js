// The Work tab's data: sources, their saved views, and loaders that return one
// item shape for every source, plus board columns where the source has them.
//
// item: { id, source, kind: "pr" | "issue" | "other", key, title, url, status,
//   group, assignee, labels, updatedAt, body, number, slug, uid, why, needs,
//   checks, review, draft, branch, link, done }
import { location, repoInfo, config, cached, invalidate, ghHost, ghJson } from "./ctx.js";
import { listPrs, listIssues } from "./github.js";
import { fetchInbox, attention } from "./inbox.js";
import { linearIssues, linearReady, jiraIssues, jiraReady, jira, adfText, jiraCreds } from "./trackers.js";
import { jiraBoards, jiraSprints, jiraBoard, jiraColumns, linearTeams, linearBoard } from "./boards.js";
import { rollup } from "./ui.js";
import { slug, worktreeBranches } from "./work.js";
import { linkKey } from "./links.js";
import { shared, agents, panes, spaces } from "./host.js";

export const SOURCES = [
  { id: "inbox", label: "Inbox" },
  { id: "agents", label: "Agents" },
  { id: "prs", label: "Pull requests" },
  { id: "github", label: "GitHub issues" },
  { id: "linear", label: "Linear" },
  { id: "jira", label: "Jira" },
];

// Built-in views per source; Jira and GitHub add config's saved queries.
export async function viewsFor(source) {
  const cfg = await config();
  switch (source) {
    case "inbox": return [{ id: "needs", label: "Needs you" }, { id: "all", label: "Everything" }];
    case "agents": return [{ id: "all", label: "All" }, { id: "needs", label: "Needs you" }, { id: "working", label: "Working" }];
    case "prs": return [{ id: "mine", label: "Mine" }, { id: "review", label: "Review requested" }, { id: "open", label: "All open" }, { id: "merged", label: "Merged" }, { id: "closed", label: "Closed" }];
    case "github": return [{ id: "open", label: "Open" }, { id: "mine", label: "Assigned to me" }, { id: "everywhere", label: "Mine, all repos" }, { id: "closed", label: "Closed" },
      ...(cfg.github?.views ?? []).map((v, i) => ({ id: `q${i}`, label: v.name, query: v.query }))];
    case "linear": return [{ id: "mine", label: "Assigned to me" }, { id: "cycle", label: "Active cycle", board: true }, { id: "closed", label: "Closed" }];
    case "jira": return [{ id: "mine", label: "Assigned to me" }, { id: "sprint", label: "Sprint", board: true }, { id: "closed", label: "Closed" },
      ...(cfg.jira?.views ?? []).map((v, i) => ({ id: `q${i}`, label: v.name, jql: v.jql }))];
  }
  return [];
}

export async function sourceReady(source) {
  if (source === "linear") return linearReady().catch(() => false);
  if (source === "jira") return jiraReady().catch(() => false);
  return true;
}

// Which repository a repo-scoped view read (the space's), so it's never a guess.
const repoNote = (repo) => `${repo.slug}${repo.branch ? ` · ${repo.branch}` : ""}${repo.on ? ` · ${repo.on}` : ""}`;

const kindGroup = (k) => (k === "progress" ? "In progress" : k === "done" ? "Done" : "To do");

function ghIssue(i, repoSlug) {
  const slugOf = i.repository?.nameWithOwner ?? repoSlug;
  const closed = i.state === "CLOSED" || i.state === "closed";
  const progress = (i.labels ?? []).some((l) => /in.?progress|doing|wip/i.test(l.name));
  const kind = closed ? "done" : progress ? "progress" : "todo";
  return {
    id: i.url, source: "github", kind: "issue", key: `#${i.number}`, number: i.number, slug: slugOf, repo: slugOf?.split("/")[1],
    title: i.title, url: i.url, status: closed ? (i.stateReason === "NOT_PLANNED" ? "Not planned" : "Closed") : progress ? "In progress" : "Open",
    group: kindGroup(kind), statusKind: kind, done: closed, labels: (i.labels ?? []).map((l) => l.name), updatedAt: i.updatedAt, body: i.body ?? "",
    assignee: (i.assignees ?? []).map((a) => a.login).join(", ") || null,
    branch: `${i.number}-${slug(i.title, 40)}`, link: linkKey("github", `${slugOf}#${i.number}`),
  };
}

function ghPr(pr, repo) {
  const checks = rollup(pr.statusCheckRollup);
  const done = pr.state !== "OPEN";
  const group = pr.state === "MERGED" ? "Merged" : pr.state === "CLOSED" ? "Closed" : pr.isDraft ? "Draft"
    : pr.reviewDecision === "CHANGES_REQUESTED" ? "Changes requested" : pr.reviewDecision === "APPROVED" ? "Approved" : "Needs review";
  return {
    id: pr.url, source: "prs", kind: "pr", key: `#${pr.number}`, number: pr.number, slug: repo.slug, repo: repo.name,
    title: pr.title, url: pr.url, status: group, group, done, draft: pr.isDraft, checks, review: pr.reviewDecision,
    assignee: pr.author?.login ?? null, labels: [], updatedAt: pr.updatedAt, body: pr.body ?? "", headRefName: pr.headRefName,
    additions: pr.additions, deletions: pr.deletions, branch: pr.headRefName, link: linkKey("pr", `${repo.slug}#${pr.number}`),
  };
}

function tracker(source, i) {
  return {
    ...i, id: i.url ?? i.key, source, kind: "issue", status: i.state ?? i.status ?? "", group: i.group ?? kindGroup(i.stateKind),
    done: i.stateKind === "done", assignee: i.assignee ?? null, labels: i.labels ?? [],
    branch: i.branch ?? `${String(i.key ?? "issue").toLowerCase()}-${slug(i.title, 40)}`, link: linkKey(source, i.key),
  };
}

// Your Jira account id, to mark which issues are yours.
const jiraMe = () => cached("jira:me", 3600000, async () => (await jira("/rest/api/3/myself")).accountId);

async function jiraSearch(jql) {
  const { site } = await jiraCreds();
  const me = await jiraMe().catch(() => null);
  const params = new URLSearchParams({ jql, maxResults: "100", fields: "summary,status,priority,labels,updated,description,assignee,issuetype" });
  const data = await jira(`/rest/api/3/search/jql?${params}`);
  return (data.issues ?? []).map((i) => {
    const cat = i.fields.status?.statusCategory?.key;
    const kind = cat === "indeterminate" ? "progress" : cat === "done" ? "done" : "todo";
    return tracker("jira", {
      key: i.key, title: i.fields.summary, url: `${site}/browse/${i.key}`, state: i.fields.status?.name ?? "", group: i.fields.status?.name ?? kindGroup(kind), stateKind: kind,
      statusId: String(i.fields.status?.id ?? ""),
      labels: [i.fields.priority?.name, ...(i.fields.labels ?? [])].filter(Boolean), updatedAt: i.fields.updated,
      body: adfText(i.fields.description).trim(), assignee: i.fields.assignee?.displayName ?? null, type: i.fields.issuetype?.name ?? null,
      mine: Boolean(me && i.fields.assignee?.accountId === me),
    });
  });
}

// Every agent Herdr knows, on every machine: live, so this is cheap enough to
// rebuild on each render. Grouped by what it needs from you.
const AGENT_GROUP = { blocked: "Needs you", done: "Done", working: "Working", idle: "Idle" };
const cleanTitle = (s) => String(s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").trim();

export function agentItems(viewId = "all") {
  const allPanes = panes(), allSpaces = spaces(), links = Object.values(shared("devkit.links") ?? {});
  const items = agents().map((a) => {
    const pane = allPanes.find((p) => p.pane === a.pane), space = allSpaces.find((s) => s.id === a.space);
    const on = space?.machine ?? null, branch = pane?.branch ?? null;
    const issue = branch ? links.find((l) => l.branch === branch && l.key && (l.on ?? null) === on) ?? null : null;
    return {
      id: a.address, source: "agents", kind: "agent", address: a.address, status: a.status, group: AGENT_GROUP[a.status] ?? "Idle",
      key: a.program?.name ?? a.app ?? "agent", program: a.program, title: cleanTitle(a.title) || a.tab_name || a.space_name,
      spaceName: a.space_name, tabName: a.tab_name, space: a.space, tab: a.tab, pane: a.pane, cwd: pane?.cwd ?? null, on, branch,
      issue, assignee: a.space_name, seq: a.seq, labels: [], link: null, done: false, updatedAt: null,
    };
  }).sort((x, y) => (y.seq ?? 0) - (x.seq ?? 0));
  const shown = viewId === "needs" ? items.filter((i) => i.status === "blocked" || i.status === "done")
    : viewId === "working" ? items.filter((i) => i.status === "working") : items;
  return { items: shown, columns: ["Needs you", "Done", "Working", "Idle"], note: `${items.length} agent${items.length === 1 ? "" : "s"}` };
}

// { items, columns?: [names in order], board?, boards?, note? } for a source's view.
export async function loadView(source, view, { force = false, jiraBoardId, linearTeamId } = {}) {
  if (force) { invalidate("inbox:"); invalidate("prs:"); invalidate("issues:"); invalidate("linear:"); invalidate("jira:"); invalidate("board:"); invalidate("work:"); }
  const { cwd, on } = location();
  const needRepo = async () => {
    const repo = await repoInfo(cwd, on);
    if (!repo?.slug) throw new Error(repo ? "This space's repository has no GitHub remote named origin." : "Open the Work tab from a space in a GitHub repository.");
    return repo;
  };
  switch (source) {
    case "agents": return agentItems(view.id);
    case "inbox": {
      const all = await fetchInbox();
      const items = (view.id === "needs" ? attention(all) : all).map((i) => ({
        ...i, group: { review: "Needs your review", mine: "Your pull requests", assigned: "Assigned to you", notifications: "Notifications" }[i.section] ?? "Other",
        status: i.why ?? i.section, done: false, branch: i.branch ?? null,
        link: i.kind === "pr" ? linkKey("pr", `${i.slug}#${i.number}`) : i.source === "github" ? linkKey("github", `${i.slug}#${i.number}`) : linkKey(i.source, i.key),
        key: i.source === "github" ? `#${i.number ?? ""}` : i.key,
      }));
      return { items, columns: ["Needs your review", "Your pull requests", "Assigned to you", "Notifications"] };
    }
    case "prs": {
      const repo = await needRepo();
      const [filter, state] = { mine: ["mine", "open"], review: ["review", "open"], open: ["all", "open"], merged: ["all", "merged"], closed: ["all", "closed"] }[view.id];
      const [prs, trees] = await Promise.all([listPrs(repo, filter, state), worktreeBranches(repo).catch(() => new Map())]);
      // A PR whose branch still has a worktree (not the main checkout) can be cleaned up once it's merged or closed.
      const items = prs.map((pr) => ({ ...ghPr(pr, repo), hasTree: trees.has(pr.headRefName) && trees.get(pr.headRefName) !== repo.main }));
      return { items, repo, note: repoNote(repo), columns: ["Draft", "Needs review", "Changes requested", "Approved", "Merged", "Closed"] };
    }
    case "github": {
      if (view.id === "everywhere" || view.query) {
        const q = view.query ?? "assignee:@me state:open";
        const h = await ghHost();
        const found = await cached(`work:gh:${q}`, 60000, () => ghJson(h.cwd, ["search", "issues", ...q.split(/\s+/).filter(Boolean), "--limit", "50",
          "--json", "number,title,url,repository,state,labels,updatedAt,body,assignees"], h.on));
        return { items: found.filter((i) => !String(i.url).includes("/pull/")).map((i) => ghIssue(i)), columns: ["To do", "In progress", "Done"] };
      }
      const repo = await needRepo();
      const [filter, state] = { open: ["all", "open"], mine: ["mine", "open"], closed: ["all", "closed"] }[view.id];
      return { items: (await listIssues(repo, filter, state)).map((i) => ghIssue(i, repo.slug)), repo, note: repoNote(repo), columns: ["To do", "In progress", "Done"] };
    }
    case "linear": {
      // These views are the viewer's assigned issues: all of them are yours.
      if (view.id !== "cycle") return { items: (await linearIssues(view.id === "closed" ? "closed" : "open")).map((i) => tracker("linear", { ...i, mine: true })), columns: ["To do", "In progress", "Done"] };
      const { me, teams } = await linearTeams();
      const team = teams.find((t) => t.id === linearTeamId) ?? teams.find((t) => t.cycle) ?? teams[0];
      if (!team) return { items: [], note: "No Linear teams found." };
      const board = await linearBoard(team, me, force);
      const items = board.columns.flatMap((c) => c.cards.map((x) => tracker("linear", { ...x, state: x.status, group: c.name, stateKind: /done|complete/i.test(c.name) ? "done" : "todo" })));
      return { items, columns: board.columns.map((c) => c.name), teams, team, note: team.cycle ? `Cycle ${team.cycle.number}${team.cycle.name ? ` · ${team.cycle.name}` : ""}` : "No active cycle: open issues" };
    }
    case "jira": {
      const boards = await jiraBoards().catch(() => []);
      const picked = shared("devkit.board.jira.picked");
      const board = boards.find((b) => b.id === jiraBoardId) ?? (picked?.id === jiraBoardId ? picked : null) ?? boards.find((b) => b.type === "scrum") ?? boards[0];
      if (view.id !== "sprint") {
        const cfg = await config();
        const jql = view.jql ?? (view.id === "closed" ? "assignee = currentUser() AND statusCategory = Done ORDER BY updated DESC"
          : cfg.jira?.jql ?? "assignee = currentUser() AND statusCategory != Done ORDER BY updated DESC");
        const items = await jiraSearch(jql);
        // Columns in the board's own order: workflow order is the board's, not a status category's.
        const cols = board ? await jiraColumns(board).catch(() => null) : null;
        if (!cols?.length) return { items, note: "Columns by status: no board columns available" };
        for (const i of items) { const col = cols.find((c) => c.statuses.has(i.statusId)); if (col) i.group = col.name; }
        return { items, columns: cols.map((c) => c.name), board, note: `Columns from ${board.name}` };
      }
      if (!board) return { items: [], note: "No Jira boards found." };
      const sprints = await jiraSprints(board).catch(() => []);
      const sprint = sprints.find((s) => s.state === "active") ?? sprints[0] ?? null;
      const data = await jiraBoard(board, sprint?.id, force);
      const items = data.columns.flatMap((c) => c.cards.map((x) => tracker("jira", { ...x, state: x.status, group: c.name, stateKind: "todo" })));
      return { items, columns: data.columns.map((c) => c.name), board, note: sprint ? `${sprint.state === "active" ? "Active sprint" : "Next sprint"}: ${sprint.name}` : "No sprint: open and recently closed issues" };
    }
  }
  return { items: [] };
}

// Board columns: the source's own, else the groups in a sensible order.
// Board columns: the source's own (a Jira board's configuration, a Linear
// team's states, the fixed PR/issue groups); anything else (a status name from
// an assigned-to-me or JQL view) in workflow order: to do, in progress, done,
// then by name within each. Never the order results happened to arrive in.
const RANK = { todo: 0, progress: 1, done: 2 };
export function columnsOf(result) {
  const seen = [...new Set(result.items.map((i) => i.group))];
  const known = (result.columns ?? []).filter((c) => seen.includes(c) || result.board || result.team);
  const rank = (g) => Math.min(...result.items.filter((i) => i.group === g).map((i) => RANK[i.statusKind ?? i.stateKind] ?? 1));
  const rest = seen.filter((g) => !known.includes(g)).sort((a, b) => rank(a) - rank(b) || String(a).localeCompare(String(b)));
  return [...known, ...rest];
}

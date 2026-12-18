// GitHub queries through the gh CLI (its own login), cached so panels share them.
import { ghJson, cached, git } from "./ctx.js";

const PR_FIELDS = "number,title,url,state,isDraft,author,headRefName,baseRefName,reviewDecision,statusCheckRollup,updatedAt,additions,deletions,mergeable,body";

// The open PR for the checked-out branch, or null.
export function currentPr(repo, ttl = 30000) {
  if (!repo?.slug || !repo.branch) return Promise.resolve(null);
  return cached(`pr:${repo.root}:${repo.branch}`, ttl, async () => {
    try { return await ghJson(repo.root, ["pr", "view", repo.branch, "--json", PR_FIELDS], repo.on); }
    catch (e) { if (/no (open )?pull requests? found/i.test(String(e))) return null; throw e; }
  });
}

// filter: mine | review | all. state: open | merged | closed | all.
export function listPrs(repo, filter, state = "open", ttl = 30000) {
  const args = ["pr", "list", "--limit", "50", "--state", state, "--json", PR_FIELDS];
  if (filter === "mine") args.push("--author", "@me");
  if (filter === "review") args.push("--search", state === "open" ? "review-requested:@me" : "reviewed-by:@me");
  return cached(`prs:${repo.root}:${filter}:${state}`, ttl, () => ghJson(repo.root, args, repo.on));
}

export function listRuns(repo, branch, ttl = 15000) {
  const args = ["run", "list", "--limit", "20", "--json", "databaseId,displayTitle,workflowName,status,conclusion,event,createdAt,updatedAt,url,headSha,headBranch"];
  if (branch) args.push("--branch", branch);
  return cached(`runs:${repo.root}:${branch}`, ttl, () => ghJson(repo.root, args, repo.on));
}

export function runJobs(repo, id, ttl = 10000) {
  return cached(`jobs:${repo.root}:${id}`, ttl, async () => (await ghJson(repo.root, ["run", "view", String(id), "--json", "jobs"], repo.on))?.jobs ?? []);
}

// state: open | closed.
export function listIssues(repo, filter, state = "open", ttl = 60000) {
  const args = ["issue", "list", "--limit", "50", "--state", state, "--json", "number,title,url,state,stateReason,labels,assignees,updatedAt,body,author"];
  if (filter === "mine") args.push("--assignee", "@me");
  return cached(`issues:${repo.root}:${filter}:${state}`, ttl, () => ghJson(repo.root, args, repo.on));
}

// One issue or PR with its conversation, for the detail pane.
export function threadOf(repo, kind, number, ttl = 20000) {
  const fields = kind === "pr"
    ? "number,title,body,url,state,isDraft,author,createdAt,comments,reviews,headRefName,baseRefName,additions,deletions"
    : "number,title,body,url,state,stateReason,author,createdAt,comments,labels";
  const R = repo.slug ? ["-R", repo.slug] : [];
  return cached(`thread:${repo.slug ?? repo.root}:${kind}:${number}`, ttl, () => ghJson(repo.root, [kind, "view", String(number), ...R, "--json", fields], repo.on));
}

// "ahead behind" against upstream, or null without one.
export function aheadBehind(repo, ttl = 10000) {
  return cached(`ab:${repo.root}:${repo.branch}`, ttl, async () => {
    const r = await git(repo.root, ["rev-list", "--left-right", "--count", "@{upstream}...HEAD"], repo.on);
    if (!r.ok) return null;
    const [behind, ahead] = r.out.split(/\s+/).map(Number);
    return { ahead, behind };
  });
}

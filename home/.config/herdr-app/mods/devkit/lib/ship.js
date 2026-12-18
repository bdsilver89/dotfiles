// Landing an agent's work: how far its branch is from base, pushing and
// opening the PR, merging (a method the repo allows), ready for review, close.
import { git, gh, ghJson, cached, invalidate } from "./ctx.js";
import { remoteGit } from "./work.js";
import { mergeBase } from "../views/changes.js";

// { files, add, del, ahead } of a branch against the merge base with origin's default.
export async function branchStat(repo) {
  const base = await mergeBase(repo).catch(() => null);
  if (!base) return null;
  const [stat, ahead] = await Promise.all([
    git(repo.root, ["diff", "--shortstat", base], repo.on),
    git(repo.root, ["rev-list", "--count", `${base}..HEAD`], repo.on),
  ]);
  const n = (re) => Number(re.exec(stat.out)?.[1] ?? 0);
  return { files: n(/(\d+) files? changed/), add: n(/(\d+) insertions?/), del: n(/(\d+) deletions?/), ahead: Number(ahead.out) || 0 };
}

// Pushes the branch (SSH, else HTTPS through gh) and opens a PR from its commits.
export async function pushAndOpenPr(repo) {
  const push = await remoteGit(repo.root, repo.on, ["push", "-u", "origin", repo.branch]);
  if (!push.ok) throw new Error(`Push failed: ${push.err}`);
  const pr = await gh(repo.root, ["pr", "create", "--fill", "--base", repo.defaultBranch, "--head", repo.branch], repo.on, { timeout: 60000 });
  if (!pr.ok) throw new Error(pr.err || "gh pr create failed");
  invalidate(`pr:${repo.root}`);
  return pr.out.trim().split("\n").pop();
}

// The instructions an agent gets to open its own PR (it writes the description).
export const openPrTask = (repo) => `Push this branch (git push -u origin ${repo.branch}) and open a pull request against ${repo.defaultBranch} with gh pr create. Write a clear title and a description that summarizes what changed and how you tested it. Reply with the PR URL.`;

// squash, merge or rebase: the first the repository allows.
export function mergeMethod(slug, where) {
  return cached(`merge:${slug}`, 3600000, async () => {
    const r = await ghJson(where.cwd, ["repo", "view", slug, "--json", "squashMergeAllowed,mergeCommitAllowed,rebaseMergeAllowed"], where.on).catch(() => null);
    return r?.squashMergeAllowed !== false ? "squash" : r?.mergeCommitAllowed ? "merge" : "rebase";
  });
}

async function prRun(where, args) {
  const r = await gh(where.cwd, args, where.on, { timeout: 60000 });
  if (!r.ok) throw new Error(r.err || `gh ${args.slice(0, 2).join(" ")} failed`);
  invalidate("pr"); invalidate("prs:"); invalidate("inbox:");
  return r.out;
}

// where: { cwd, on } to run gh (a checkout, or the gh host).
export async function mergePr(where, slug, number, { auto = false } = {}) {
  const method = await mergeMethod(slug, where);
  await prRun(where, ["pr", "merge", String(number), "-R", slug, `--${method}`, ...(auto ? ["--auto"] : [])]);
  return method;
}
export const readyPr = (where, slug, number) => prRun(where, ["pr", "ready", String(number), "-R", slug]);
export const closePr = (where, slug, number) => prRun(where, ["pr", "close", String(number), "-R", slug]);

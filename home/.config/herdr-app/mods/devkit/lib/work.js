// Starting work the way Orca does: an issue or PR becomes a worktree, a space on
// it, and an agent there with the task as its first message.
import { run, spaces, panes, readTextFile, appHome, home, notify } from "./host.js";
import { git, gh, sh, config, invalidate, cached } from "./ctx.js";
import { pickedArgv } from "./agents.js";
import { remember } from "./links.js";
import { prepareWorktree } from "./project.js";

export const slug = (text, max = 48) => String(text ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
  .replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, max).replace(/-+$/, "") || "work";

async function worktreeRoot(on) {
  let dir = "~/.herdr/worktrees";
  try { dir = JSON.parse((await readTextFile(`${appHome()}/settings.json`)) ?? "{}")?.worktrees?.directory ?? dir; } catch {}
  let userHome = home();
  if (on) { const r = await sh("sh", ["-c", "printf %s \"$HOME\""], { on }); if (r.ok) userHome = r.out; }
  return dir.replace(/^~(?=$|\/)/, userHome).replace(/\/+$/, "");
}

// The space already showing a folder, if any.
function spaceAt(path, on) {
  const all = panes();
  return spaces().find((s) => (s.machine ?? null) === (on ?? null) && (() => {
    const tabs = new Set(s.tabs.map((t) => t.id));
    const at = all.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
    return at === path || at?.startsWith(path + "/");
  })());
}

// Fetches from origin. When that fails because SSH can't authenticate (a remote
// machine without your SSH key: Herdr doesn't forward the agent), retries once
// over HTTPS with gh as the credential helper, for this command only: the repo's
// remote and config stay as they are.
const SSH_FAILED = /publickey|host key verification|could not read from remote|ssh: |connection (closed|refused|timed out)/i;
const VIA_GH = ["-c", "url.https://github.com/.insteadOf=git@github.com:", "-c", "url.https://github.com/.insteadOf=ssh://git@github.com/",
  "-c", "credential.https://github.com.helper=", "-c", "credential.https://github.com.helper=!gh auth git-credential"];

// Any git command that talks to origin (fetch, push), with that fallback.
export async function remoteGit(cwd, on, args) {
  const first = await git(cwd, args, on, { timeout: 120000 });
  if (first.ok || !SSH_FAILED.test(first.err)) return first;
  const viaGh = await git(cwd, [...VIA_GH, ...args], on, { timeout: 120000 });
  return viaGh.ok ? { ...viaGh, viaHttps: true }
    : { ...viaGh, err: `SSH failed (${first.err.split("\n")[0]}) and HTTPS through gh failed too: ${viaGh.err}` };
}

export const fetchOrigin = (repo, refspecs = []) => remoteGit(repo.main, repo.on, ["fetch", "--quiet", "origin", ...refspecs]);

// branch → checkout path for every worktree of the repo (the main one included).
export function worktreeBranches(repo, ttl = 10000) {
  return cached(`wt:${repo.main}`, ttl, async () => {
    const list = await git(repo.main, ["worktree", "list", "--porcelain"], repo.on), out = new Map();
    for (const block of list.out.split(/\n\n+/)) {
      const path = /^worktree (.+)$/m.exec(block)?.[1], branch = /^branch refs\/heads\/(.+)$/m.exec(block)?.[1];
      if (path && branch) out.set(branch, path);
    }
    return out;
  });
}

export async function existingCheckout(repo, branch) {
  const list = await git(repo.main, ["worktree", "list", "--porcelain"], repo.on);
  for (const block of list.out.split(/\n\n+/)) {
    const path = /^worktree (.+)$/m.exec(block)?.[1];
    if (path && block.includes(`\nbranch refs/heads/${branch}`)) return path;
  }
  return null;
}

// Opens an agent on `task`: in an existing checkout of `branch`, else in a new
// worktree made from origin/<base> (or by `gh pr checkout` for a PR).
// `link` (a links.js key) records the branch, so the item shows its agent.
// `meta` ({ key, title, url }) is kept with the link, so the status bar can name the item.
export async function startWork({ repo, branch, task, name, pr, link, base: baseOverride, meta }) {
  const on = repo.on, argv = await pickedArgv(on);
  if (link) remember(link, { branch, on, ...(meta ?? {}) });
  try {
    let path = await existingCheckout(repo, branch);
    if (!path) {
      path = `${await worktreeRoot(on)}/${repo.name}/${slug(branch, 80)}`;
      if (pr) {
        // GitHub keeps every PR's head at refs/pull/N/head on the base repo, forks
        // included: fetch it straight into the branch (no gh pr checkout, whose own
        // git can't use the HTTPS fallback).
        const f = await fetchOrigin(repo, [`+refs/pull/${pr}/head:refs/heads/${branch}`]);
        if (!f.ok) throw new Error(f.err);
        const add = await git(repo.main, ["worktree", "add", path, branch], on);
        if (!add.ok) throw new Error(add.err);
        await git(repo.main, ["config", `branch.${branch}.remote`, "origin"], on);
        await git(repo.main, ["config", `branch.${branch}.merge`, `refs/heads/${branch}`], on);
      } else {
        const cfg = await config();
        const base = baseOverride || cfg.base_branch || repo.defaultBranch;
        const f = await fetchOrigin(repo, [base]);
        if (!f.ok) notify({ title: `Couldn't fetch origin/${base}`, body: `Starting from the last fetched copy. ${f.err.split("\n")[0].slice(0, 200)}`, level: "warning" });
        const exists = (await git(repo.main, ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`], on)).ok;
        const add = await git(repo.main, exists ? ["worktree", "add", path, branch] : ["worktree", "add", "--no-track", "-b", branch, path, `origin/${base}`], on);
        if (!add.ok) throw new Error(add.err);
      }
      invalidate(`repo:`);
      // .devkit.json: copy files in and run setup before the agent starts.
      await prepareWorktree(repo, path);
    }
    const shown = spaceAt(path, on);
    if (shown) run("tab.new", { space: shown.id, name, argv, task, folder: path });
    else run("space.new", { name: name ?? branch, folder: path, machine: on ?? "", argv, task });
    return path;
  } catch (e) {
    notify({ title: "Couldn't start work", body: String(e?.message ?? e).slice(0, 400), level: "error" });
    return null;
  }
}

// An agent on `task` in a new tab of the current space, no worktree.
export async function startHere({ task, name, folder, on, link, meta, branch }) {
  const space = spaces().find((s) => s.active);
  if (link && space) remember(link, { space: space.id, tabName: name, on, branch: branch ?? null, ...(meta ?? {}) });
  run("tab.new", { name, argv: await pickedArgv(on), task, folder });
}

// Closes the spaces on a branch's worktree, removes the checkout (refusing if
// it has uncommitted changes) and deletes the branch if it's merged.
export async function removeWorktree(repo, branch) {
  const on = repo.on, path = await existingCheckout(repo, branch);
  if (!path) return notify({ title: "No worktree", body: `${branch} isn't checked out in a worktree.`, level: "info" });
  if (path === repo.main) return notify({ title: "Not removed", body: `${branch} is checked out in the main checkout.`, level: "warning" });
  const dirty = await git(path, ["status", "--porcelain"], on);
  if (dirty.out) return notify({ title: "Not removed", body: `${path} has uncommitted changes.`, level: "warning" });
  for (let s; (s = spaceAt(path, on));) { run("space.close", { id: s.id, confirmed: true }); if (spaceAt(path, on) === s) break; }
  const rm = await git(repo.main, ["worktree", "remove", path], on);
  if (!rm.ok) return notify({ title: "Couldn't remove worktree", body: rm.err.slice(0, 300), level: "error" });
  const del = await git(repo.main, ["branch", "-d", branch], on);
  invalidate("repo:"); invalidate("wt:");
  notify({ title: "Worktree removed", body: del.ok ? `${branch} deleted too.` : `Kept branch ${branch} (${del.err.split("\n")[0]}).`, level: "success" });
}

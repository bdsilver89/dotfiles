// Opt-in feedback that goes to agents by itself: failing checks and new review
// comments on the PR of the branch an agent is on. Each event is sent once, and
// only to an agent that isn't busy (idle or done); a busy one gets it later.
import { agents, panes, spaces, shared, setShared, hc, notify } from "./host.js";
import { repoInfo, ghJson, cached } from "./ctx.js";
import { currentPr } from "./github.js";
import { rollup } from "./ui.js";

const SETTINGS = "devkit.auto", SEEN = "devkit.auto.seen";
export const autoSettings = () => shared(SETTINGS) ?? { ci: false, reviews: false };
export const setAuto = (patch) => setShared(SETTINGS, { ...autoSettings(), ...patch });

const failing = (pr) => (pr.statusCheckRollup ?? [])
  .filter((c) => ["FAILURE", "ERROR", "TIMED_OUT", "STARTUP_FAILURE"].includes(String(c.conclusion || c.state || "").toUpperCase()))
  .map((c) => c.name || c.context).filter(Boolean).sort();

// Review feedback count: reviews with a body or a verdict, PR comments, and inline comments.
async function feedbackCount(repo, pr) {
  return cached(`fb:${repo.slug}#${pr.number}`, 60000, async () => {
    const d = await ghJson(repo.root, ["pr", "view", String(pr.number), "--json", "reviews,comments"], repo.on);
    const inline = await ghJson(repo.root, ["api", `repos/${repo.slug}/pulls/${pr.number}/comments`, "--jq", "length"], repo.on).catch(() => 0);
    return (d?.reviews ?? []).filter((r) => r.body || r.state !== "COMMENTED").length + (d?.comments ?? []).length + (Number(inline) || 0);
  });
}

// One agent per branch (the most recently active), on branches that have a PR.
async function targets() {
  const byBranch = new Map(), allPanes = panes(), allSpaces = spaces();
  for (const a of agents()) {
    const pane = allPanes.find((p) => p.pane === a.pane);
    if (!pane?.branch || !pane.cwd) continue;
    const on = allSpaces.find((s) => s.id === a.space)?.machine ?? null, key = `${on}|${pane.branch}`;
    if (!byBranch.has(key) || byBranch.get(key).agent.seq < a.seq) byBranch.set(key, { agent: a, cwd: pane.cwd, on });
  }
  const out = [];
  for (const t of byBranch.values()) {
    const repo = await repoInfo(t.cwd, t.on).catch(() => null);
    if (!repo?.slug || !repo.branch || repo.branch === repo.defaultBranch) continue;
    const pr = await currentPr(repo, 60000).catch(() => null);
    if (pr?.state === "OPEN") out.push({ ...t, repo, pr });
  }
  return out;
}

async function deliver(t, text, label) {
  const r = await hc(["send", t.agent.address, text]).catch(() => ({ code: 1 }));
  if (r.code === 0) notify({ title: label, body: `to ${t.agent.program?.name ?? "the agent"} in ${t.agent.space_name}`, level: "info", timeout: 4000 });
  return r.code === 0;
}

export async function runAuto() {
  const settings = autoSettings();
  if (!settings.ci && !settings.reviews) return;
  const seen = { ...(shared(SEEN) ?? {}) };
  let changed = false;
  for (const t of await targets()) {
    const { repo, pr } = t, ready = t.agent.status === "idle" || t.agent.status === "done", id = `${repo.slug}#${pr.number}`;
    if (settings.ci && rollup(pr.statusCheckRollup) === "fail") {
      const names = failing(pr), key = `ci:${id}:${names.join(",")}`;
      if (!seen[key] && ready) {
        const text = `CI is failing on your pull request #${pr.number} (${pr.url}): ${names.join(", ") || "some checks"}. Read the failures with \`gh pr checks ${pr.number}\` and \`gh run view <run-id> --log-failed\`, find the root cause, fix it, and commit.`;
        if (await deliver(t, text, `Sent CI failures on #${pr.number}`)) { seen[key] = Date.now(); changed = true; }
      }
    }
    if (settings.reviews) {
      const count = await feedbackCount(repo, pr).catch(() => null), key = `rv:${id}`;
      if (count == null) continue;
      // The first look records a baseline: only feedback that arrives after that is sent.
      if (seen[key] === undefined) { seen[key] = count; changed = true; continue; }
      if (count > seen[key] && ready) {
        const text = `New review feedback on your pull request #${pr.number} (${pr.url}). Read it with \`gh pr view ${pr.number} --comments\` and the inline comments with \`gh api repos/${repo.slug}/pulls/${pr.number}/comments\`, address each point, commit, and summarize what you changed.`;
        if (await deliver(t, text, `Sent new review feedback on #${pr.number}`)) { seen[key] = count; changed = true; }
      }
    }
  }
  if (changed) setShared(SEEN, seen);
}

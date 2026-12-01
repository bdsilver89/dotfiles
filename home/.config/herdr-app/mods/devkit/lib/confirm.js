// Destructive actions go through Herdr's confirm dialog, which can only run a
// command: the action waits in shared state and the status bar (which listens
// for devkit.* commands) carries it out on "devkit.pending".
import { openOverlay, setShared, shared, notify, run } from "./host.js";
import { removeWorktree } from "./work.js";
import { mergePr, closePr } from "./ship.js";

const KEY = "devkit.pending";

export function confirmThen(title, detail, action) {
  setShared(KEY, { ...action, at: Date.now() });
  openOverlay({ mod: "confirm", kind: "dialog", width: 440, props: { title, detail, command: { name: "devkit.pending" } } });
}

export async function runPending() {
  const a = shared(KEY);
  setShared(KEY, null);
  if (!a || Date.now() - a.at > 10 * 60000) return;
  try {
    if (a.type === "remove-worktrees") for (const b of a.branches) await removeWorktree(a.repo, b);
    else if (a.type === "merge-pr") {
      const method = await mergePr(a.where, a.slug, a.number, { auto: a.auto });
      notify({ title: a.auto ? `Auto-merge on for #${a.number}` : `Merged #${a.number}`, body: `${method}${a.auto ? " when checks and reviews pass" : ""}`, level: "success", timeout: 4000 });
    } else if (a.type === "close-pr") {
      await closePr(a.where, a.slug, a.number);
      notify({ title: `Closed #${a.number}`, level: "success", timeout: 3000 });
    } else if (a.type === "kill-agent") run("terminal.kill", { terminal: a.address });
  } catch (e) {
    notify({ title: "That didn't work", body: String(e?.message ?? e).slice(0, 300), level: "error" });
  }
  setShared("devkit.work.request", { refresh: true, at: Date.now() });
}

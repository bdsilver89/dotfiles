// Destructive actions go through Herdr's confirm dialog, which can only run a
// command: the action waits in shared state and the status bar (which listens
// for devkit.* commands) carries it out on "devkit.pending".
import { openOverlay, setShared, shared } from "./host.js";
import { removeWorktree } from "./work.js";

const KEY = "devkit.pending";

export function confirmThen(title, detail, action) {
  setShared(KEY, { ...action, at: Date.now() });
  openOverlay({ mod: "confirm", kind: "dialog", width: 440, props: { title, detail, command: { name: "devkit.pending" } } });
}

export async function runPending() {
  const a = shared(KEY);
  setShared(KEY, null);
  if (!a || Date.now() - a.at > 10 * 60000) return;
  if (a.type === "remove-worktrees") for (const b of a.branches) await removeWorktree(a.repo, b);
  setShared("devkit.work.request", { refresh: true, at: Date.now() });
}

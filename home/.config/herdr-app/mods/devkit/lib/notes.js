// Review notes on changed lines, per branch, sent to the agent working there as
// one message (Orca's "review AI output" loop). Kept in shared state until sent
// or cleared, so they survive reloads.
import { shared, setShared, hc, notify } from "./host.js";
import { workOn } from "./links.js";
import { startHere } from "./work.js";

const KEY = "devkit.notes";
const scope = (repo) => JSON.stringify([repo?.on ?? null, repo?.main ?? repo?.root, repo?.branch ?? null]);

export const notesFor = (repo) => (repo ? shared(KEY)?.[scope(repo)] ?? [] : []);

function save(repo, list) {
  const all = { ...(shared(KEY) ?? {}) };
  if (list.length) all[scope(repo)] = list; else delete all[scope(repo)];
  setShared(KEY, all);
}

export function addNote(repo, note) { save(repo, [...notesFor(repo), { ...note, at: Date.now() }]); }
export function removeNote(repo, at) { save(repo, notesFor(repo).filter((n) => n.at !== at)); }
export function clearNotes(repo) { save(repo, []); }

export function notesMessage(notes) {
  const lines = notes.map((n, i) => {
    const where = `${n.path}:${n.line}${n.side === "old" ? " (removed line)" : ""}`;
    return `${i + 1}. ${where}: ${n.text}${n.code ? `\n   > ${n.code.trim().slice(0, 200)}` : ""}`;
  });
  return `Review notes on your changes:\n\n${lines.join("\n")}\n\nAddress each note, then summarize what you changed for each one.`;
}

// To the agent on this branch (hc send pastes and submits, waiting out a
// half-typed draft); without one, a new agent starts with the notes as its task.
export async function sendNotes(repo) {
  const notes = notesFor(repo);
  if (!notes.length) return;
  const text = notesMessage(notes), work = workOn({ branch: repo.branch, on: repo.on });
  if (work?.agent) {
    const r = await hc(["send", work.agent.address, text]).catch((e) => ({ code: 1, stderr: String(e) }));
    if (r.code !== 0) return notify({ title: "Notes not sent", body: String(r.stderr || r.stdout).slice(0, 300), level: "error" });
    notify({ title: `${notes.length} note${notes.length === 1 ? "" : "s"} sent`, body: `to ${work.agent.program?.name ?? "the agent"} in ${work.space.name}`, level: "success", timeout: 3000 });
  } else {
    await startHere({ task: text, name: `review ${repo.branch ?? ""}`.slice(0, 40), folder: repo.root, on: repo.on });
    notify({ title: "No agent on this branch", body: "Started one with your notes.", level: "info", timeout: 3000 });
  }
  clearNotes(repo);
}

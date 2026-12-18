// Keys for devkit's commands, per platform. Herdr reads keys.json, which is the
// person's own file, so nothing is bound until they confirm; then each command
// gets the first candidate that no binding uses yet (in any section, since a
// terminal binding would shadow a layout one while a terminal has focus).
import { keys, window, appHome, readTextFile, writeTextFile } from "./host.js";

export const SECTION = "layout:developer";

// macOS: Cmd. Windows and Linux: Ctrl+Shift (plain Ctrl+letters belong to the
// shell, Ctrl+Alt is AltGr on Windows, and Ctrl+Shift+F is Herdr's terminal find).
export const WANTED = [
  { action: "devkit.goto", label: "Go to file", mac: ["cmd-o", "cmd-shift-o"], other: ["ctrl-shift-o", "ctrl-shift-y"] },
  { action: "devkit.search", label: "Search in project", mac: ["cmd-shift-f", "cmd-alt-f"], other: ["ctrl-shift-s", "ctrl-shift-h"] },
  { action: "devkit.work", label: "Work tab", mac: ["cmd-shift-j"], other: ["ctrl-shift-j", "ctrl-shift-u"] },
  { action: "devkit.changes", label: "Changes panel", mac: ["cmd-shift-g"], other: ["ctrl-shift-g"] },
  { action: "devkit.toggle", label: "Show or hide the side panel", mac: ["cmd-shift-b"], other: ["ctrl-shift-b"] },
  { action: "devkit.actions", label: "Run an action", mac: ["cmd-shift-r"], other: ["ctrl-shift-r"] },
  { action: "devkit.docs", label: "Documents", mac: ["cmd-shift-m"], other: ["ctrl-shift-m"] },
];

// "shift-cmd-O" and "cmd-shift-o" are the same key.
export function normalize(k) {
  const parts = String(k).toLowerCase().split("-");
  let key = parts.pop();
  if (key === "" && parts[parts.length - 1] === "") { parts.pop(); key = "-"; }
  return [...new Set(parts)].sort().concat(key).join("-");
}

const isMac = () => window()?.platform === "macos";

// One row per wanted command: { action, label, key, bound (already has a key), taken: [key → action] }.
export function keyPlan(all = keys(), mac = isMac()) {
  const used = new Map(all.map((b) => [normalize(b.keys), b.action]));
  return WANTED.map((w) => {
    const bound = all.filter((b) => b.action === w.action).map((b) => b.keys);
    const candidates = mac ? w.mac : w.other;
    const key = bound.length ? null : candidates.find((c) => !used.has(normalize(c))) ?? null;
    const taken = candidates.filter((c) => used.has(normalize(c))).map((c) => ({ key: c, action: used.get(normalize(c)) }));
    return { ...w, key, bound, taken };
  });
}

// Adds the chosen keys to keys.json's layout:developer section.
export async function writeKeys(rows) {
  const path = `${appHome()}/keys.json`, before = await readTextFile(path);
  const doc = before ? JSON.parse(before) : {};
  const section = { ...(doc[SECTION] ?? {}) };
  for (const r of rows) if (r.key) section[r.key] = r.action;
  doc[SECTION] = section;
  await writeTextFile(path, JSON.stringify(doc, null, 2) + "\n", before);
}

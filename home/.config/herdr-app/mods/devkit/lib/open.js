// Opening devkit views from anywhere.
import { run, spaces, shared, setShared } from "./host.js";
import { isMarkdown } from "./markdown.js";

// An item's conversation (and for PRs its files and checks) beside the terminals.
export function openDetail(props) {
  run("pane.split", { direction: "right", mod: "devkit", props: { view: "detail", ...props } });
}

// The Work tab of the shown space: selects it when it's already open, else opens
// it. `want` ({ source, mode }) is picked up by the tab, open or not.
export function openWork(want = {}) {
  if (want.source || want.mode) setShared("devkit.work.request", { ...want, at: Date.now() });
  const space = spaces().find((s) => s.active);
  const tab = space?.tabs.find((t) => t.name === "Work");
  if (tab) run("tab.select", { id: tab.id });
  else run("tab.new", { name: "Work", mod: "devkit", props: { view: "work" } });
}

// A file beside the focused pane: Markdown in the document viewer, anything
// else in the file view at `line`. `root` (the repo) keeps a recent list.
export function openFile({ path, on = null, line = null, root = null }) {
  if (root && path.startsWith(root + "/")) rememberFile(root, on, path.slice(root.length + 1));
  run("pane.split", { direction: "right", mod: "devkit", props: isMarkdown(path) ? { view: "markdown", path, on } : { view: "file", path, on, line } });
}

// Recently opened files per repo, newest first.
const RECENT = "devkit.recent.files";
const recentKey = (root, on) => JSON.stringify([on ?? null, root]);
export const recentFiles = (root, on) => shared(RECENT)?.[recentKey(root, on)] ?? [];
export function rememberFile(root, on, rel) {
  const all = { ...(shared(RECENT) ?? {}) }, key = recentKey(root, on);
  all[key] = [rel, ...(all[key] ?? []).filter((p) => p !== rel)].slice(0, 30);
  const keys = Object.keys(all);
  if (keys.length > 40) delete all[keys[0]];
  setShared(RECENT, all);
}

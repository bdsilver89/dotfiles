// Opening devkit views from anywhere.
import { run, spaces, setShared } from "./host.js";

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

// The developer layout's side panel: a column `dev-panel` holding the stack
// `dev-panel-body`, whose children are these ids.
import { layout, run } from "./host.js";

export const PANEL = "dev-panel", STACK = "dev-panel-body";

export const PANELS = [
  { id: "inbox", label: "Inbox", icon: "inbox" },
  { id: "files", label: "Files", icon: "files" },
  { id: "changes", label: "Changes", icon: "diff" },
  { id: "prs", label: "PRs", icon: "pr" },
  { id: "issues", label: "Issues", icon: "issue" },
  { id: "ci", label: "CI", icon: "ci" },
  { id: "slack", label: "Slack", icon: "chat" },
];

function find(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const c of node.children ?? []) { const f = find(c, id); if (f) return f; }
  return null;
}

// { present, hidden, active } of the side panel in the shown layout.
export function panelState() {
  const root = layout(), panel = find(root, PANEL), stack = find(root, STACK);
  return { present: Boolean(panel && stack), hidden: Boolean(panel?.hidden), active: stack?.active ?? null };
}

// Shows `id`; picking the one already shown hides the panel.
export function showPanel(id, { toggle = true } = {}) {
  const s = panelState();
  if (!s.present) return false;
  if (toggle && !s.hidden && s.active === id) run("layout.hide", { id: PANEL });
  else { run("layout.select", { stack: STACK, child: id }); run("layout.show", { id: PANEL }); }
  return true;
}

export const togglePanel = () => panelState().present && run("layout.toggle", { id: PANEL });

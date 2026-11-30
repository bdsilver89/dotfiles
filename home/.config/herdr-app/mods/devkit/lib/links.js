// Which space, tab and agent are working on an issue or PR. Found by branch
// (any pane on the item's branch, however it was started) or by a link
// recorded when work started without one ("Start here"). Links persist in
// Herdr's shared state.
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, panes, agents, shared, setShared, run, theme } from "./host.js";
import { icon } from "./ctx.js";

const KEY = "devkit.links";
const RANK = { blocked: 0, done: 1, working: 2, idle: 3 };

export const linkKey = (source, id) => `${source}:${id}`;

export function remember(key, link) {
  const all = { ...(shared(KEY) ?? {}) };
  all[key] = { ...link, at: Date.now() };
  // Keep the newest 300.
  const keys = Object.keys(all).sort((a, b) => all[b].at - all[a].at);
  for (const k of keys.slice(300)) delete all[k];
  setShared(KEY, all);
}

export function forget(key) {
  const all = { ...(shared(KEY) ?? {}) };
  delete all[key];
  setShared(KEY, all);
}

// { space, tab, agent } for an item: its branch first, then a recorded link. null when nothing is open.
export function workOn({ key, branch, on = null }) {
  const sp = spaces(), tabsById = new Map();
  for (const s of sp) for (const t of s.tabs) tabsById.set(t.id, { space: s, tab: t });
  let tabs = [];
  if (branch) {
    const seen = new Set();
    for (const p of panes()) {
      if (p.branch !== branch || seen.has(p.tab)) continue;
      const hit = tabsById.get(p.tab);
      if (hit && (hit.space.machine ?? null) === (on ?? null)) { seen.add(p.tab); tabs.push(hit); }
    }
  }
  const link = key ? shared(KEY)?.[key] : null;
  if (!tabs.length && link?.space) {
    const s = sp.find((x) => x.id === link.space);
    const t = s?.tabs.find((x) => x.id === link.tab || (link.tabName && x.name === link.tabName));
    if (t) tabs.push({ space: s, tab: t });
  }
  if (!tabs.length) return null;
  const ids = new Set(tabs.map((x) => x.tab.id));
  const agent = agents().filter((a) => ids.has(a.tab)).sort((a, b) => RANK[a.status] - RANK[b.status] || b.seq - a.seq)[0] ?? null;
  const home = agent ? tabs.find((x) => x.tab.id === agent.tab) : tabs[0];
  return { space: home.space, tab: home.tab, agent, count: tabs.length };
}

export function goTo(work) {
  if (!work) return;
  if (work.agent) run("agent.focus", { terminal: work.agent.address });
  else { run("space.select", { id: work.space.id }); run("tab.select", { id: work.tab.id }); }
}

// A small status chip for a row: the agent's state, or that a space is open.
export function workBadge(work) {
  if (!work) return null;
  const t = theme(), st = work.agent?.status;
  const color = st ? t[st] : t.accent;
  const label = st === "working" ? "agent working" : st === "blocked" ? "agent needs you" : st === "done" ? "agent done" : st === "idle" ? "agent idle" : "space open";
  return h_flex().flex_none().gap(4).items_center().px(6).h(17).rounded(9).border_1().border_color(color + "66").bg(color + "1f").text_size(10.5).text_color(color)
    .child(st === "working" ? svg(icon("spinner")).size(10).spin(900) : div().size(6).rounded(3).bg(color)).child(label);
}

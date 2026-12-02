// Top bar for the developer layout: the space's tabs, the + menu, and a button
// per side panel. Behaves like Herdr's own tab bar (rename, menu, drag to
// reorder, wheel to switch) and remembers the open panel per space.
import { div, svg, image } from "gpui-kit";
import { h_flex, ScrollHandle } from "gpui-base";
import { spaces, panes, run, openOverlay, theme, window, layout, settings, shared } from "../lib/host.js";
import { PANELS, PANEL, STACK, panelState, showPanel } from "../lib/panels.js";
import { icon } from "../lib/ctx.js";
import { openSetup } from "./setup.js";
import { openActions } from "./actions.js";
import { openWork } from "../lib/open.js";

function find(node, id) {
  if (node?.id === id) return node;
  for (const c of node?.children ?? []) { const f = find(c, id); if (f) return f; }
  return null;
}

// An agent's live title stands in for a tab nobody named; a given name stays.
const strip = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").trim();
function tabLabel(tab, lead) {
  const prog = lead?.program?.name, base = tab.named ? tab.name : prog ?? "Terminal";
  if (!lead?.program?.agent || (tab.named && tab.name !== prog)) return base;
  const live = strip(lead.title);
  const useful = live && live !== prog && live !== lead.terminal && !/^[~/]/.test(live) && !live.includes("@");
  return useful ? live : base;
}

export default class TabBar {
  init(_p, _cx) {
    this.pressed = null; this.scroll = ScrollHandle.new(); this.swipe = { acc: 0, at: 0, last: 0, steps: 0 };
    try { this.panels = JSON.parse(localStorage.getItem("panels") ?? "{}") ?? {}; } catch { this.panels = {}; }
  }

  wheel(e) {
    if (e.delta_lines) { if (e.delta_lines.y) run(e.delta_lines.y > 0 ? "tab.prev" : "tab.next"); return; }
    const s = this.swipe, now = Date.now();
    if (e.touch_phase === "started" || now - s.at > 250 || e.delta.y * s.acc < 0) Object.assign(s, { acc: 0, steps: 0 });
    s.at = now; s.acc += e.delta.y;
    const need = s.steps ? 60 : 20;
    if (Math.abs(s.acc) < need || now - s.last < 100) return;
    s.acc -= Math.sign(s.acc) * need; s.steps++; s.last = now;
    run(e.delta.y > 0 ? "tab.prev" : "tab.next");
  }

  // Switching spaces restores that space's panel; changing it records it.
  syncPanel(space) {
    const ps = panelState();
    if (!space || !ps.present) return;
    const now = ps.hidden ? null : ps.active;
    if (space.id !== this.space) {
      const first = this.space === undefined;
      this.space = space.id; this.pending = null;
      if (!first && space.id in this.panels) {
        const want = this.panels[space.id];
        if (want !== now) {
          this.pending = { want, until: Date.now() + 1000 };
          if (want) { run("layout.select", { stack: STACK, child: want }); run("layout.show", { id: PANEL }); }
          else run("layout.hide", { id: PANEL });
          return;
        }
      }
    }
    if (this.pending) { if (this.pending.want !== now && Date.now() < this.pending.until) return; this.pending = null; }
    if (this.panels[space.id] === now) return;
    this.panels[space.id] = now;
    localStorage.setItem("panels", JSON.stringify(this.panels));
  }

  tab(c, i, shown, space, active, t) {
    const lead = panes().find((p) => p.tab === c.id && p.program?.agent) ?? panes().find((p) => p.tab === c.id);
    const program = lead?.program, name = tabLabel(c, lead);
    const stop = (_e, cx) => cx.stop_propagation();
    return h_flex().id(`tab-${c.id}`).h(29).px(10).gap(7).rounded(7).items_center().flex_none().text_size(12.8)
      .when(i <= active, (el) => el.on_size_change((_s, cx) => { this.scroll.scroll_to_item(active); cx.notify(); }))
      .border(1).border_color(c.active ? t.border : t.chrome).bg(c.active ? t.raised : t.chrome).text_color(c.active ? t.foreground : t.muted)
      .hover((s) => s.bg(t.hover))
      .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.pressed = i; if (e.click_count === 2) run("tab.rename", { id: c.id }); })
      .on_mouse_up("left", () => {
        const from = this.pressed; this.pressed = null;
        if (from !== null && from !== i) run("tab.move", { id: shown[from].id, index: space.tabs.findIndex((x) => x.id === c.id) + 1 });
        else run("tab.select", { id: c.id });
      })
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: c.id, space: space.id } } }); })
      .when(Boolean(program?.icon), (el) => el.child(program.tint ? svg(program.icon).size(14).text_color(t.muted) : image(program.icon).size(14)))
      .child(div().max_w(170).truncate().child(c.zoomed ? `${name} Z` : name))
      .when(c.status === "working", (el) => el.child(svg(icon("spinner")).size(12).flex_none().text_color(t.working).spin(900)))
      .when(c.status === "blocked" || c.status === "done", (el) => el.child(div().size(6).rounded(3).bg(t[c.status])))
      .when(c.active, (el) => el.child(div().id(`close-${c.id}`).text_color(t.dim).hover((s) => s.text_color(t.foreground)).on_mouse_down("left", stop)
        .on_click((_e, cx) => { cx.stop_propagation(); run("tab.close", { id: c.id }); }).child(svg(icon("close")).size(12))));
  }

  // Opens the Work tab (issues, PRs, boards); counts what needs you.
  workButton(t) {
    const space = spaces().find((s) => s.active), shown = space?.tabs.find((x) => x.active)?.name === "Work";
    const n = Number(shared("devkit.inbox.count")) || 0;
    return h_flex().id("tb-work").h(26).px(9).gap(5).flex_none().items_center().rounded(6).text_size(12)
      .bg(shown ? t.selected : t.chrome).text_color(shown ? t.foreground : t.muted).hover((s) => s.bg(t.hover))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(() => openWork()).tooltip("Work: issues, pull requests and boards")
      .child(svg(icon("inbox")).size(14)).child("Work")
      .when(n > 0, (e) => e.child(div().px(5).h(15).flex().items_center().rounded(8).bg(t.accent).text_color(t.accent_foreground).text_size(10).font_semibold().child(String(n))));
  }

  render(_cx) {
    const t = theme(), space = spaces().find((s) => s.active), shown = space?.tabs ?? [];
    const active = shown.findIndex((c) => c.active);
    if (shown[active]?.id !== this.selected) { this.selected = shown[active]?.id; if (active >= 0) this.scroll.scroll_to_item(active); }
    this.syncPanel(space);
    const ps = panelState(), root = layout(), sidebar = find(root, "sidebar"), w = window();
    const stop = (_e, cx) => cx.stop_propagation();
    const lights = w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen && root?.traffic_lights
      ? Math.max(10, (root.traffic_lights[0] + 64) / settings().zoom - (sidebar?.hidden ? 0 : sidebar?.size?.px ?? 0)) : 10;
    const plain = (id, child, action) => div().id(id).size(26).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_mouse_down("left", stop).on_click(action).child(child);
    const panelButton = (p) => {
      const on = !ps.hidden && ps.active === p.id;
      return h_flex().id(`panel-${p.id}`).h(26).px(8).gap(5).flex_none().items_center().rounded(6).text_size(12)
        .bg(on ? t.selected : t.chrome).text_color(on ? t.foreground : t.muted).hover((s) => s.bg(t.hover))
        .on_mouse_down("left", stop).on_click(() => showPanel(p.id))
        .child(svg(icon(p.icon)).size(14)).child(p.label);
    };
    return h_flex().size_full().min_w(0).px(10).pl(lights).gap(3).items_center().bg(t.chrome).border_b(1).border_color(t.border)
      .on_mouse_up("left", () => { this.pressed = null; }).on_scroll_wheel((e) => this.wheel(e))
      .child(h_flex().id("tab-scroll").flex_1().min_w(0).h_full().items_center().gap(3).overflow_x_scrollbar().track_scroll(this.scroll)
        .children(shown.map((c, i) => this.tab(c, i, shown, space, active, t))))
      .child(plain("tab-new", svg(icon("plus")).size(14), () => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 })))
      .child(div().w(1).h(16).mx(4).bg(t.border))
      .child(this.workButton(t))
      .when(ps.present, (el) => el.child(div().w(1).h(16).mx(4).bg(t.border)).children(PANELS.map(panelButton)))
      .child(plain("dev-run", svg(icon("play")).size(13), () => openActions()).tooltip("Run: this repo's actions (Dev, Test, …)"))
      .child(plain("dev-setup", svg(icon("settings")).size(14), () => openSetup()).tooltip("Developer setup: tokens and integrations"))
      .when(Boolean(w?.buttons), (el) => el
        .child(plain("minimize", "−", () => run("window.minimize")))
        .child(plain("maximize", "□", () => run("window.maximize")))
        .child(plain("close-window", svg(icon("close")).size(13), () => run("window.close"))));
  }
}

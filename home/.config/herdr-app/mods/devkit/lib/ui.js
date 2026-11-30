// Small pieces every panel shares, drawn in theme colors so any theme fits.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, Scrollbar, InputState, Input, TextView } from "gpui-base";
import { theme } from "./host.js";
import { icon } from "./ctx.js";

export const ROW = 26;

// .child() rejects null and undefined, and API data (a missing title, state or
// label) produces both. Every data-carrying child goes through this.
export const str = (v) => (v == null ? "" : String(v));

export function header(title, ...right) {
  const t = theme();
  return h_flex().h(38).flex_none().px(12).gap(6).items_center().border_b(1).border_color(t.border)
    .child(div().font_semibold().text_size(13).child(str(title)))
    .child(div().flex_1())
    .children(right.filter(Boolean));
}

export function iconButton(id, name, tip, onClick, { active = false, busy = false } = {}) {
  const t = theme();
  return div().id(id).size(24).flex_none().flex().items_center().justify_center().rounded(6).cursor_pointer()
    .text_color(active ? t.accent : t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
    .tooltip(tip).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((e, cx) => { cx.stop_propagation(); onClick(e, cx); })
    .child(busy ? svg(icon("spinner")).size(14).spin(900) : svg(icon(name)).size(14));
}

export function button(id, label, onClick, { primary = false, disabled = false, glyph } = {}) {
  const t = theme();
  return h_flex().id(id).h(24).px(8).gap(5).flex_none().items_center().rounded(6).text_size(11.5)
    .bg(primary && !disabled ? t.solid : t.raised).text_color(disabled ? t.dim : primary ? t.solid_foreground : t.foreground)
    .border_1().border_color(primary && !disabled ? t.solid : t.border)
    .when(!disabled, (e) => e.cursor_pointer().hover((s) => s.bg(primary ? t.solid : t.hover)).on_click((ev, cx) => { cx.stop_propagation(); onClick(ev, cx); }))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .when(Boolean(glyph), (e) => e.child(svg(icon(glyph)).size(12)))
    .child(str(label));
}

// A row of choices, one picked: [{ id, label, count? }].
export function segmented(id, options, value, onPick) {
  const t = theme();
  return h_flex().flex_none().mx(10).my(8).p(2).gap(2).rounded(7).bg(t.raised).text_size(11.5).children(options.map((o) => {
    const on = o.id === value;
    return h_flex().id(`${id}-${o.id}`).flex_1().h(22).gap(5).justify_center().items_center().rounded(5).cursor_pointer()
      .bg(on ? t.background : t.raised).text_color(on ? t.foreground : t.muted).when(on, (e) => e.shadow_sm())
      .hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => onPick(o.id, cx))
      .child(str(o.label))
      .when(o.count != null, (e) => e.child(div().text_size(10).text_color(t.dim).child(String(o.count))));
  }));
}

export function pill(text, color, { solid = false } = {}) {
  const t = theme();
  return div().flex_none().px(6).h(17).flex().items_center().rounded(9).text_size(10.5)
    .border_1().border_color(color + "66").bg(solid ? color : color + "1f").text_color(solid ? t.background : color).child(str(text));
}

export const dot = (color, size = 8) => div().size(size).flex_none().rounded(size / 2).bg(color);

export function empty(text, action) {
  const t = theme();
  return v_flex().p(16).gap(10).items_center().text_size(12).text_color(t.dim)
    .child(div().text_center().child(str(text))).when(Boolean(action), (e) => e.child(action));
}

export function errorBox(text) {
  const t = theme();
  return div().m(10).p(10).rounded(8).bg(t.blocked + "18").border_1().border_color(t.blocked + "55").text_size(11.5).text_color(t.foreground).child(str(text));
}

// A scrolling column with a scrollbar that never steals the panel's flex sizing.
export function scrollArea(id, children) {
  return div().flex_1().min_h(0).relative()
    .child(v_flex().id(id).absolute().inset_0().overflow_y_scroll().py(4).children(children))
    .child(Scrollbar.vertical(id).absolute().inset_0());
}

export function searchInput(state, focused) {
  const t = theme();
  return h_flex().flex_none().mx(10).mt(8).h(28).px(8).gap(6).items_center().rounded(7).border_1()
    .border_color(focused ? t.accent : t.border).bg(t.background).cursor_text()
    .child(svg(icon("search")).size(13).text_color(t.dim))
    .child(Input.new(state).flex_1().h_full().text_size(12).text_color(t.foreground));
}

export function newInput(placeholder, view, field) {
  const state = InputState.new({ placeholder });
  state.on("focus", (_e, cx) => { view[field] = true; cx.notify(); });
  state.on("blur", (_e, cx) => { view[field] = false; cx.notify(); });
  return state;
}

// Status colors for checks, runs and reviews.
export function checkColor(state) {
  const t = theme();
  switch (state) {
    case "pass": case "success": case "APPROVED": case "completed": return t.done;
    case "fail": case "failure": case "timed_out": case "startup_failure": case "CHANGES_REQUESTED": return t.blocked;
    case "pending": case "in_progress": case "queued": case "waiting": case "requested": return t.working;
    default: return t.dim;
  }
}

// One summary for a PR's statusCheckRollup: pass, fail, pending or none.
export function rollup(checks) {
  if (!checks?.length) return "none";
  let pending = false;
  for (const c of checks) {
    const v = (c.conclusion || c.state || c.status || "").toUpperCase();
    if (["FAILURE", "ERROR", "TIMED_OUT", "CANCELLED", "ACTION_REQUIRED", "STARTUP_FAILURE"].includes(v)) return "fail";
    if (["PENDING", "QUEUED", "IN_PROGRESS", "EXPECTED", "WAITING", "REQUESTED", ""].includes(v)) pending = true;
  }
  return pending ? "pending" : "pass";
}

// Markdown, selectable, links open in the browser. Long text is cut at `max` chars.
export function markdown(id, text, { size = 12.5, max } = {}) {
  const t = theme(), raw = str(text), body = max && raw.length > max ? raw.slice(0, max) + "\n\n…" : raw;
  return div().w_full().min_w(0).text_size(size).text_color(t.foreground)
    .child(TextView.markdown(id, body || "_No description._").selectable(true).raw_html(false));
}

// A row of small text filters: [[id, label], ...].
export function filterRow(id, options, value, onPick) {
  const t = theme();
  return h_flex().flex_none().px(12).pb(4).gap(12).text_size(11.5).children(options.map(([v, label]) =>
    div().id(`${id}-${v}`).cursor_pointer().text_color(value === v ? t.foreground : t.dim).when(value === v, (e) => e.font_semibold())
      .hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => onPick(v, cx)).child(str(label))));
}

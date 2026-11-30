// The agents a Start button can launch: Herdr's installed agents (programs.json
// `run` entries), with the last one picked remembered across panels.
import { div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { knownAgents, theme, shared, setShared } from "./host.js";
import { cached, config } from "./ctx.js";
import { str } from "./ui.js";

const PICK = "devkit.agent";

export function installedAgents(on = null) {
  return cached(`agents:${on}`, 60000, async () => (await knownAgents({ on })).filter((a) => a.installed));
}

// The argv to start: the picked agent if still installed, else config.agent, else the first.
export async function pickedArgv(on = null) {
  const list = await installedAgents(on).catch(() => []);
  const picked = list.find((a) => a.key === shared(PICK));
  if (picked) return picked.run;
  const cfg = await config();
  if (Array.isArray(cfg.agent) && cfg.agent.length) return cfg.agent;
  return list[0]?.run ?? ["claude"];
}

// A row of agent chips; `list` comes from installedAgents(). Always an element:
// it goes straight into .child(), which rejects null.
export function agentPicker(id, list) {
  const t = theme(), current = shared(PICK) ?? list?.[0]?.key;
  if (!list?.length) return div().text_size(11).text_color(t.dim).child("No installed agents found on this machine; Start uses config.agent, else claude.");
  return h_flex().gap(4).items_center().flex_wrap().text_size(11)
    .child(div().text_color(t.dim).mr(2).child("Agent"))
    .children(list.map((a) => {
      const on = a.key === current;
      return h_flex().id(`${id}-${a.key}`).h(22).px(7).gap(5).items_center().rounded(11).cursor_pointer()
        .border_1().border_color(on ? t.accent : t.border).bg(on ? t.accent + "22" : t.background).text_color(on ? t.foreground : t.muted)
        .hover((s) => s.border_color(t.accent)).on_click((_e, cx) => { cx.stop_propagation(); setShared(PICK, a.key); })
        .when(Boolean(a.icon), (e) => e.child(a.tint ? svg(a.icon).size(12) : image(a.icon).size(12)))
        .child(str(a.name));
    }));
}

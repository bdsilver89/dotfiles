// "Developer: set up keys": which key each devkit command would get on this
// platform, what's already bound or taken, and a button that adds them to
// keys.json. props: { overlay }.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, props, closeOverlay, openOverlay, notify, settings } from "../lib/host.js";
import { keyPlan, writeKeys, SECTION } from "../lib/keys.js";
import { button, str } from "../lib/ui.js";

export function openKeys() {
  openOverlay({ mod: "devkit", kind: "dialog", width: 580, height: 480, props: { view: "keys" } });
}

export default class Keys {
  init(_p, _cx) { this.rows = keyPlan(); }

  save(cx) {
    this.busy = true; cx.notify();
    cx.spawn(async (cx) => {
      try {
        await writeKeys(this.rows);
        notify({ title: "Keys added", body: `In keys.json under "${SECTION}".`, level: "success", timeout: 4000 });
        closeOverlay(props().overlay);
      } catch (e) { this.error = String(e?.message ?? e).slice(0, 300); }
      finally { this.busy = false; cx.notify(); }
    });
  }

  render(_cx) {
    const t = theme(), mono = settings().font_family ?? "JetBrains Mono", adding = this.rows.filter((r) => r.key);
    const cap = (k) => div().px(6).h(20).flex().items_center().rounded(5).border_1().border_color(t.border).bg(t.raised).font_family(mono).text_size(11).child(str(k));
    return v_flex().size_full().min_h(0).bg(t.popover).text_color(t.foreground)
      .child(h_flex().h(48).flex_none().px(18).items_center().border_b(1).border_color(t.border).child(div().text_size(15).font_semibold().child("Keys for devkit")))
      .child(v_flex().flex_1().min_h(0).px(18).py(12).gap(8).overflow_y_scroll().id("keys-body")
        .child(div().text_size(12).text_color(t.muted).child("Each command gets the first free key on this computer. They go in your keys.json, only for the developer layout."))
        .children(this.rows.map((r) => h_flex().h(30).gap(10).items_center().text_size(12.5)
          .child(div().w(200).flex_none().child(r.label))
          .child(r.bound.length ? h_flex().gap(4).children(r.bound.map(cap)).child(div().text_size(11).text_color(t.dim).child("already bound"))
            : r.key ? cap(r.key)
            : div().text_size(11).text_color(t.blocked).child("no free key"))
          .child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(t.dim)
            .child(r.taken.length ? `taken: ${r.taken.map((x) => `${x.key} (${x.action})`).join(", ")}` : ""))))
        .child(div().pt(6).text_size(11).text_color(t.dim).child("Herdr stops updating its default keys in a keys.json you've edited; add new defaults by hand after that."))
        .when(Boolean(this.error), (e) => e.child(div().p(8).rounded(6).bg(t.blocked + "18").text_size(11.5).child(str(this.error)))))
      .child(h_flex().h(54).flex_none().px(18).gap(8).items_center().justify_end().border_t(1).border_color(t.border)
        .child(button("keys-cancel", "Cancel", () => closeOverlay(props().overlay)))
        .child(button("keys-save", this.busy ? "Adding…" : adding.length ? `Add ${adding.length} key${adding.length === 1 ? "" : "s"}` : "Nothing to add",
          (_e, cx) => this.save(cx), { primary: true, disabled: this.busy || !adding.length })));
  }
}

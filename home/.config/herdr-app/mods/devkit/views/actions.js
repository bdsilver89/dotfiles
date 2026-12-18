// The Run menu: the focused repo's actions from .devkit.json (Dev, Test, …),
// each in a terminal at the repo; Run setup again; Edit .devkit.json.
// props: { overlay }.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, props, closeOverlay, openOverlay, writeTextFile, notify } from "../lib/host.js";
import { location, repoInfo, icon } from "../lib/ctx.js";
import { projectConfig, runAction, prepareWorktree, FILE } from "../lib/project.js";
import { editFile } from "./files.js";
import { str } from "../lib/ui.js";

export function openActions() {
  openOverlay({ mod: "devkit", kind: "popup", width: 320, height: 380, props: { view: "actions" } });
}

const TEMPLATE = {
  setup: ["npm install"],
  copy: [".env"],
  actions: [{ name: "Dev", command: "npm run dev", place: "tab" }, { name: "Test", command: "npm test", place: "down" }],
};

export default class Actions {
  init(_p, cx) {
    const { cwd, on } = location();
    cx.spawn(async (cx) => {
      this.repo = await repoInfo(cwd, on).catch(() => null);
      this.project = this.repo ? await projectConfig(this.repo).catch(() => null) : null;
      this.loaded = true; cx.notify();
    });
  }

  dismiss() { closeOverlay(props().overlay); }

  run(a) { this.dismiss(); runAction(a, this.repo.root, this.repo.on); }

  setup() {
    const repo = this.repo;
    this.dismiss();
    prepareWorktree(repo, repo.root);
  }

  // Opens .devkit.json in the editor, writing a starting point first when
  // there's none (on this computer; elsewhere the editor creates it).
  async edit() {
    const repo = this.repo, path = `${repo.root}/${FILE}`;
    this.dismiss();
    if (!this.project?.file && !repo.on) {
      try { await writeTextFile(path, JSON.stringify(TEMPLATE, null, 2) + "\n", null); }
      catch (e) { notify({ title: `Couldn't create ${FILE}`, body: String(e?.message ?? e), level: "error" }); return; }
    }
    editFile(path, repo.root);
  }

  render(_cx) {
    const t = theme(), p = this.project, actions = p?.actions ?? [];
    const item = (id, glyph, label, detail, onClick) => h_flex().id(id).h(36).flex_none().mx(6).px(8).gap(9).items_center().rounded(6).cursor_pointer()
      .hover((s) => s.bg(t.hover)).on_click(() => onClick())
      .child(svg(icon(glyph)).size(13).flex_none().text_color(t.muted))
      .child(v_flex().flex_1().min_w(0).child(div().truncate().text_size(12.5).child(str(label)))
        .when(Boolean(detail), (e) => e.child(div().truncate().text_size(10.5).text_color(t.dim).font_family("JetBrains Mono").child(str(detail)))));
    return v_flex().size_full().min_h(0).bg(t.popover).text_color(t.foreground).py(6)
      .child(div().px(14).pt(4).pb(6).text_size(10.5).font_semibold().text_color(t.dim).child(this.repo ? `RUN IN ${this.repo.name.toUpperCase()}` : "RUN"))
      .when(!this.loaded, (e) => e.child(div().px(14).py(6).text_size(12).text_color(t.dim).child("Loading…")))
      .when(this.loaded && !this.repo, (e) => e.child(div().px(14).py(6).text_size(12).text_color(t.dim).child("Focus a terminal in a repository.")))
      .when(Boolean(p?.error), (e) => e.child(div().mx(10).p(8).rounded(6).bg(t.blocked + "18").text_size(11).child(str(p.error))))
      .when(Boolean(this.repo), (e) => e
        .children(actions.map((a, i) => item(`act-${i}`, "play", a.name, a.command, () => this.run(a))))
        .when(this.loaded && !actions.length, (e) => e.child(div().px(14).py(6).text_size(11.5).text_color(t.dim)
          .child(`No actions yet. Add them to ${FILE} with "actions": [{ "name", "command" }].`)))
        .child(div().h(1).mx(10).my(6).bg(t.border))
        .when(Boolean(p?.setup.length), (e) => e.child(item("act-setup", "refresh", "Run setup here", p.setup.join(" && "), () => this.setup())))
        .child(item("act-edit", "edit", p?.file ? `Edit ${FILE}` : `Create ${FILE}`, p?.file ? null : "setup, files to copy, actions", () => this.edit())));
  }
}

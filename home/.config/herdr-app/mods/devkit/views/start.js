// The start composer: confirm how work on an item begins. Agent, where (a new
// worktree on a branch, or this checkout), the base branch, and the task the
// agent gets, all prefilled; Enter starts. props: { item, kind?, overlay }.
import { div, svg, image } from "gpui-kit";
import { v_flex, h_flex, Input, InputState, Textarea, TextareaState } from "gpui-base";
import { theme, props, closeOverlay, openOverlay, shared, setShared, window } from "../lib/host.js";
import { location, repoInfo, icon } from "../lib/ctx.js";
import { installedAgents } from "../lib/agents.js";
import { startWork, startHere } from "../lib/work.js";
import { taskFor } from "../lib/tasks.js";
import { button, str } from "../lib/ui.js";

export function openStart(item, kind) {
  // Props are stored as given: keep just what the composer and starting need.
  const keep = ["source", "kind", "key", "number", "slug", "title", "url", "body", "branch", "headRefName", "link", "repo"];
  const slim = Object.fromEntries(keep.filter((k) => item[k] != null).map((k) => [k, k === "body" ? String(item.body).slice(0, 4000) : item[k]]));
  openOverlay({ mod: "devkit", kind: "dialog", width: 600, height: 560, props: { view: "start", item: slim, kind } });
}

export default class Start {
  init(p, cx) {
    this.item = p.item ?? {}; this.kind = p.kind ?? "work"; this.mode = "worktree"; this.agents = [];
    this.branch = InputState.new({ value: this.item.branch ?? this.item.headRefName ?? "", placeholder: "branch name" });
    this.base = InputState.new({ value: "", placeholder: "origin's default branch" });
    this.task = TextareaState.new({ value: taskFor(this.item, this.kind), rows: 6 });
    this.task.set_auto_grow(4, 9);
    this.handle = cx.focus_handle();
    cx.spawn(async (cx) => {
      const { cwd, on } = location();
      this.repo = await repoInfo(cwd, on).catch(() => null);
      if (this.repo) this.base.set_value(this.repo.defaultBranch);
      this.agents = await installedAgents(this.repo?.on ?? on ?? null).catch(() => []);
      // A PR's branch exists already; a repo-less space can only start here.
      if (!this.repo) this.mode = "here";
      cx.notify();
    });
    this.handle.focus();
  }

  go() {
    const item = this.item, task = this.task.value().trim(), name = `${item.key ?? ""} ${item.title ?? ""}`.trim().slice(0, 40);
    const meta = { key: item.key, title: item.title, url: item.url };
    if (this.mode === "here" || !this.repo) startHere({ task, name, folder: this.repo?.root, on: this.repo?.on ?? location().on, link: item.link, meta });
    else startWork({ repo: this.repo, branch: this.branch.value().trim(), base: this.base.value().trim() || undefined, pr: item.kind === "pr" ? item.number : undefined,
      task, link: item.link, meta, name });
    closeOverlay(props().overlay);
  }

  field(label, child) {
    const t = theme();
    return h_flex().gap(10).items_center()
      .child(div().w(78).flex_none().text_size(12).text_color(t.muted).child(label))
      .child(div().flex_1().min_w(0).child(child));
  }

  box(state, t) {
    return div().h(30).px(9).flex().items_center().rounded(7).border_1().border_color(t.border).bg(t.background).cursor_text()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(Input.new(state).h_full().w_full().text_size(12.5).text_color(t.foreground));
  }

  render(_cx) {
    const t = theme(), it = this.item, picked = shared("devkit.agent") ?? this.agents[0]?.key;
    const chip = (id, on, label, onClick, iconEl) => h_flex().id(id).h(26).px(9).gap(6).items_center().rounded(13).cursor_pointer().text_size(12)
      .border_1().border_color(on ? t.accent : t.border).bg(on ? t.accent + "22" : t.background).text_color(on ? t.foreground : t.muted)
      .hover((s) => s.border_color(t.accent)).on_click(onClick).when(Boolean(iconEl), (e) => e.child(iconEl)).child(label);
    return v_flex().id("start").size_full().min_h(0).bg(t.popover).text_color(t.foreground).track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key === "enter" && (e.modifiers?.platform || e.modifiers?.control)) { this.go(); cx.stop_propagation(); }
        else if (e.key === "escape") { closeOverlay(props().overlay); cx.stop_propagation(); }
      })
      .child(v_flex().px(18).pt(16).pb(10).gap(4).border_b(1).border_color(t.border)
        .child(div().text_size(11.5).text_color(t.dim).child(`${it.kind === "pr" ? "Pull request" : "Issue"} ${str(it.key)}${it.repo ? ` · ${it.repo}` : ""}`))
        .child(div().text_size(15).font_semibold().child(str(it.title))))
      .child(v_flex().flex_1().min_h(0).px(18).py(14).gap(12)
        .child(this.field("Agent", h_flex().gap(6).flex_wrap().children(this.agents.length ? this.agents.map((a) =>
          chip(`st-ag-${a.key}`, a.key === picked, a.name, () => setShared("devkit.agent", a.key), a.icon ? (a.tint ? svg(a.icon).size(13) : image(a.icon).size(13)) : null))
          : [div().text_size(12).text_color(t.dim).child("config.agent, else claude")])))
        .child(this.field("Where", h_flex().gap(6)
          .child(chip("st-wt", this.mode === "worktree", it.kind === "pr" ? "PR worktree" : "New worktree", (_e, cx) => { if (this.repo) { this.mode = "worktree"; cx.notify(); } }, svg(icon("branch")).size(13)))
          .child(chip("st-here", this.mode === "here", "This checkout", (_e, cx) => { this.mode = "here"; cx.notify(); }, svg(icon("terminal")).size(13)))))
        .when(this.mode === "worktree", (e) => e
          .child(this.field("Branch", this.box(this.branch, t)))
          .when(it.kind !== "pr", (e) => e.child(this.field("From", this.box(this.base, t)))))
        .child(v_flex().gap(6).flex_1().min_h(0)
          .child(div().text_size(12).text_color(t.muted).child("Task"))
          .child(div().p(8).rounded(7).border_1().border_color(t.border).bg(t.background).text_size(12.5).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .child(Textarea.new(this.task)))))
      .child(h_flex().h(54).flex_none().px(18).gap(8).items_center().border_t(1).border_color(t.border)
        .child(div().flex_1().text_size(11).text_color(t.dim).child(this.repo ? (this.mode === "here" ? `New tab in ${this.repo.name}` : `Worktree of ${this.repo.name}${this.repo.on ? ` on ${this.repo.on}` : ""}`) : "No repository here: starts in this space"))
        .child(div().text_size(11).text_color(t.dim).child(window()?.platform === "macos" ? "⌘↵" : "Ctrl+Enter"))
        .child(button("st-cancel", "Cancel", () => closeOverlay(props().overlay)))
        .child(button("st-go", "Start agent", () => this.go(), { primary: true, glyph: "agent" })));
  }
}

// New issue: GitHub (this space's repo), Jira (project, type) or Linear (team).
// Title and description; the last project, type and team are remembered.
// props: { source?, overlay }.
import { div } from "gpui-kit";
import { v_flex, h_flex, Input, InputState, Textarea, TextareaState } from "gpui-base";
import { theme, props, closeOverlay, openOverlay, shared, setShared, notify, window } from "../lib/host.js";
import { location, repoInfo, config } from "../lib/ctx.js";
import { linearReady, jiraReady } from "../lib/trackers.js";
import { linearTeams } from "../lib/boards.js";
import { createIssue } from "../lib/issueops.js";
import { button, str } from "../lib/ui.js";

export function openNewIssue(source) {
  openOverlay({ mod: "devkit", kind: "dialog", width: 560, height: 520, props: { view: "newissue", source } });
}

const LAST = "devkit.newissue";

export default class NewIssue {
  init(p, cx) {
    const last = shared(LAST) ?? {};
    this.source = ["github", "jira", "linear"].includes(p.source) ? p.source : last.source ?? "github";
    this.ready = { github: true }; this.teams = []; this.teamId = last.teamId ?? null;
    this.title = InputState.new({ placeholder: "Title" });
    this.title.on("submit", (_e, cx) => this.create(cx));
    this.body = TextareaState.new({ placeholder: "Description (optional, Markdown)", rows: 6 });
    this.body.set_auto_grow(4, 10);
    this.project = InputState.new({ value: last.project ?? shared("devkit.board.jira.picked")?.project ?? "", placeholder: "Project key, e.g. ENG" });
    this.type = InputState.new({ value: last.type ?? "Task", placeholder: "Issue type" });
    this.handle = cx.focus_handle();
    cx.spawn(async (cx) => {
      const { cwd, on } = location();
      const [repo, j, l, cfg] = await Promise.all([repoInfo(cwd, on).catch(() => null), jiraReady().catch(() => false), linearReady().catch(() => false), config()]);
      this.repo = repo; this.ready = { github: Boolean(repo?.slug), jira: j, linear: l };
      if (!this.project.value() && cfg.jira?.project) this.project.set_value(cfg.jira.project);
      if (l) { this.teams = (await linearTeams().catch(() => ({ teams: [] }))).teams; this.teamId ??= this.teams[0]?.id ?? null; }
      cx.notify();
    });
    this.title.focus();
  }

  create(cx) {
    const title = this.title.value().trim();
    if (!title || this.busy) return;
    const source = this.source, project = this.project.value().trim().toUpperCase(), type = this.type.value().trim();
    if (source === "jira" && !project) { this.error = "Enter the Jira project key."; return cx.notify(); }
    if (source === "linear" && !this.teamId) { this.error = "Pick a Linear team."; return cx.notify(); }
    if (source === "github" && !this.repo?.slug) { this.error = "This space has no GitHub repository."; return cx.notify(); }
    this.busy = true; this.error = null; cx.notify();
    cx.spawn(async (cx) => {
      try {
        const r = await createIssue({ source, title, body: this.body.value().trim(), slug: this.repo?.slug, project, type, teamId: this.teamId });
        setShared(LAST, { source, project, type, teamId: this.teamId });
        // The Work tab reloads to show it.
        setShared("devkit.work.request", { refresh: true, at: Date.now() });
        notify({ title: `Created ${r.key}`, body: title, level: "success", timeout: 4000 });
        closeOverlay(props().overlay);
      } catch (e) { this.error = String(e?.message ?? e).slice(0, 400); }
      finally { this.busy = false; cx.notify(); }
    });
  }

  field(label, child) {
    const t = theme();
    return h_flex().gap(10).items_center().child(div().w(78).flex_none().text_size(12).text_color(t.muted).child(label)).child(div().flex_1().min_w(0).child(child));
  }

  box(state, t) {
    return div().h(30).px(9).flex().items_center().rounded(7).border_1().border_color(t.border).bg(t.background).cursor_text()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(Input.new(state).h_full().w_full().text_size(12.5).text_color(t.foreground));
  }

  render(_cx) {
    const t = theme();
    const chip = (id, on, label, onClick, disabled) => div().id(id).h(26).px(10).flex().items_center().rounded(13).text_size(12).border_1()
      .border_color(on ? t.accent : t.border).bg(on ? t.accent + "22" : t.background).text_color(disabled ? t.dim : on ? t.foreground : t.muted)
      .when(!disabled, (e) => e.cursor_pointer().hover((s) => s.border_color(t.accent)).on_click(onClick)).child(label);
    const sources = [["github", this.repo?.slug ? `GitHub · ${this.repo.name}` : "GitHub"], ["jira", "Jira"], ["linear", "Linear"]];
    return v_flex().id("newissue").size_full().min_h(0).bg(t.popover).text_color(t.foreground).track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key === "enter" && (e.modifiers?.platform || e.modifiers?.control)) { this.create(cx); cx.stop_propagation(); }
        else if (e.key === "escape") { closeOverlay(props().overlay); cx.stop_propagation(); }
      })
      .child(h_flex().h(48).flex_none().px(18).items_center().border_b(1).border_color(t.border).child(div().text_size(15).font_semibold().child("New issue")))
      .child(v_flex().flex_1().min_h(0).px(18).py(14).gap(12)
        .child(this.field("In", h_flex().gap(6).children(sources.map(([id, label]) =>
          chip(`ni-${id}`, this.source === id, this.ready[id] === false ? `${label} (not set up)` : label, (_e, cx) => { this.source = id; this.error = null; cx.notify(); }, this.ready[id] === false)))))
        .when(this.source === "jira", (e) => e.child(this.field("Project", this.box(this.project, t))).child(this.field("Type", this.box(this.type, t))))
        .when(this.source === "linear", (e) => e.child(this.field("Team", h_flex().gap(6).flex_wrap().children(this.teams.length ? this.teams.map((tm) =>
          chip(`ni-team-${tm.id}`, tm.id === this.teamId, str(tm.name), (_e, cx) => { this.teamId = tm.id; cx.notify(); })) : [div().text_size(12).text_color(t.dim).child("Loading teams…")]))))
        .child(this.field("Title", this.box(this.title, t)))
        .child(v_flex().gap(6).flex_1().min_h(0).child(div().text_size(12).text_color(t.muted).child("Description"))
          .child(div().p(8).rounded(7).border_1().border_color(t.border).bg(t.background).text_size(12.5).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(Textarea.new(this.body))))
        .when(Boolean(this.error), (e) => e.child(div().p(8).rounded(6).bg(t.blocked + "18").text_size(11.5).child(str(this.error)))))
      .child(h_flex().h(54).flex_none().px(18).gap(8).items_center().border_t(1).border_color(t.border)
        .child(div().flex_1().text_size(11).text_color(t.dim).child(window()?.platform === "macos" ? "⌘↵ to create" : "Ctrl+Enter to create"))
        .child(button("ni-cancel", "Cancel", () => closeOverlay(props().overlay)))
        .child(button("ni-create", this.busy ? "Creating…" : "Create issue", (_e, cx) => this.create(cx), { primary: true, disabled: this.busy })));
  }
}

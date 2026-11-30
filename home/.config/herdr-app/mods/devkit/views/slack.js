// Slack: your recent mentions and the channels listed in config, read with a
// user token. Messages open in Slack or go to an agent as a task.
import { div } from "gpui-kit";
import { v_flex, h_flex, Input } from "gpui-base";
import { theme, window, notify } from "../lib/host.js";
import { config, secret, cached, invalidate, openUrl, ago, location, repoInfo, configVersion } from "../lib/ctx.js";
import { openSetup } from "./setup.js";
import { startHere } from "../lib/work.js";
import { readJson } from "../lib/trackers.js";
import { header, iconButton, segmented, button, empty, errorBox, scrollArea, newInput, str } from "../lib/ui.js";

const users = globalThis[Symbol.for("devkit.slackUsers.v1")] ??= new Map();

async function api(method, params = {}, post = false) {
  const token = await secret((await config()).slack?.token);
  if (!token) throw new Error("no-token");
  const r = post
    ? await fetch(`https://slack.com/api/${method}`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=utf-8" }, body: JSON.stringify(params) })
    : await fetch(`https://slack.com/api/${method}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${token}` } });
  const body = await readJson(r, "Slack", method);
  if (!body.ok) throw new Error(`${method}: ${body.error}${body.needed ? ` (needs ${body.needed})` : ""}`);
  return body;
}

const me = () => cached("slack:me", 3600000, () => api("auth.test"));
const channels = () => cached("slack:channels", 3600000, async () => {
  const out = new Map();
  let cursor = "";
  for (let page = 0; page < 5; page++) {
    const r = await api("conversations.list", { types: "public_channel,private_channel", exclude_archived: "true", limit: "1000", ...(cursor ? { cursor } : {}) });
    for (const c of r.channels) out.set(c.name, c.id);
    cursor = r.response_metadata?.next_cursor;
    if (!cursor) break;
  }
  return out;
});

const names = new Map();
async function userName(id) {
  if (!id) return "someone";
  if (!users.has(id)) users.set(id, api("users.info", { user: id }).then((r) => r.user.profile?.display_name || r.user.real_name || r.user.name).catch(() => id));
  const name = await users.get(id);
  names.set(id, name);
  return name;
}

function clean(text) {
  return (text ?? "")
    .replace(/<@([A-Z0-9]+)(?:\|([^>]+))?>/g, (_m, id, name) => `@${name ?? names.get(id) ?? "user"}`)
    .replace(/<#[A-Z0-9]+\|([^>]*)>/g, "#$1").replace(/<!(here|channel|everyone)>/g, "@$1")
    .replace(/<(https?:[^|>]+)\|([^>]+)>/g, "$2").replace(/<(https?:[^>]+)>/g, "$1")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

export default class Slack {
  init(_p, cx) {
    this.tab = "mentions"; this.items = null; this.expanded = null; this.channels = []; this.threads = {};
    this.reply = newInput("Reply in thread", this, "typingReply");
    this.reply.on("submit", (_e, cx) => this.sendReply(cx));
    this.post = newInput("Message", this, "typingPost");
    this.post.on("submit", (_e, cx) => this.sendPost(cx));
    this.reconfigure(cx);
    cx.timer.every(90000, (cx) => { if (window()?.visible !== false) this.load(cx, true); });
  }

  // Channels and token come from config; re-read whenever Setup saves.
  reconfigure(cx) {
    this.cfgv = configVersion();
    cx.spawn(async (cx) => {
      this.channels = (await config()).slack?.channels ?? [];
      if (this.tab !== "mentions" && !this.channels.includes(this.tab)) this.tab = "mentions";
      this.error = null; this.items = null; this.load(cx, true); cx.notify();
    });
  }

  load(cx, force = false) {
    const tab = this.tab;
    if (this.loading === tab && !force) return;
    this.loading = tab;
    cx.spawn(async (cx) => {
      try {
        if (force) invalidate(`slack:list:`);
        const items = await cached(`slack:list:${tab}`, 60000, async () => {
          const who = await me();
          let raw;
          if (tab === "mentions") {
            const r = await api("search.messages", { query: `<@${who.user_id}>`, sort: "timestamp", sort_dir: "desc", count: "30" });
            raw = r.messages.matches.map((m) => ({ ts: m.ts, user: m.user, name: m.username, text: m.text, channel: m.channel?.name, channelId: m.channel?.id, permalink: m.permalink,
              thread: /[?&]thread_ts=([\d.]+)/.exec(m.permalink ?? "")?.[1] ?? m.ts }));
          } else {
            const id = (await channels()).get(tab.replace(/^#/, ""));
            if (!id) throw new Error(`Channel #${tab} not found (or the token can't see it)`);
            const r = await api("conversations.history", { channel: id, limit: "40" });
            raw = r.messages.filter((m) => !m.subtype || m.subtype === "thread_broadcast")
              .map((m) => ({ ts: m.ts, user: m.user, text: m.text, channel: tab, channelId: id, replies: m.reply_count ?? 0, thread: m.thread_ts ?? m.ts }));
          }
          const mentioned = new Set(raw.flatMap((m) => [...(m.text ?? "").matchAll(/<@([A-Z0-9]+)>/g)].map((x) => x[1])));
          await Promise.all([...raw.map(async (m) => { m.name = m.name || (await userName(m.user)); }), ...[...mentioned].map(userName)]);
          return raw.map((m) => ({ ...m, text: clean(m.text) }));
        });
        if (this.tab !== tab) return;
        this.items = items; this.error = null;
      } catch (e) {
        if (this.tab === tab) { this.error = String(e?.message ?? e); this.items = []; }
      } finally { if (this.loading === tab) this.loading = false; cx.notify(); }
    });
  }

  // Replies to the thread a message belongs to (its parent left out when it's the message itself).
  loadThread(m, cx) {
    const id = `${m.channelId}-${m.ts}`;
    cx.spawn(async (cx) => {
      try {
        const r = await api("conversations.replies", { channel: m.channelId, ts: m.thread, limit: "50" });
        const list = r.messages.filter((x) => x.ts !== m.ts);
        await Promise.all(list.map(async (x) => { x.name = await userName(x.user); }));
        this.threads[id] = list.map((x) => ({ ts: x.ts, name: x.name, text: clean(x.text) }));
      } catch (e) { this.threads[id] = { error: String(e?.message ?? e) }; }
      cx.notify();
    });
  }

  expand(m, cx) {
    const id = `${m.channelId}-${m.ts}`;
    this.expanded = this.expanded === id ? null : id;
    this.reply.set_value("");
    if (this.expanded) this.loadThread(m, cx);
    cx.notify();
  }

  send(params, input, after, cx) {
    const text = input.value().trim();
    if (!text || this.sending) return;
    this.sending = true; cx.notify();
    cx.spawn(async (cx) => {
      try { await api("chat.postMessage", { ...params, text }, true); input.set_value(""); after(cx); }
      catch (e) { notify({ title: "Slack message not sent", body: String(e?.message ?? e).replace("missing_scope", "the token needs the chat:write scope"), level: "error" }); }
      finally { this.sending = false; cx.notify(); }
    });
  }

  sendReply(cx) {
    const m = (this.items ?? []).find((x) => `${x.channelId}-${x.ts}` === this.expanded);
    if (m) this.send({ channel: m.channelId, thread_ts: m.thread }, this.reply, (cx) => this.loadThread(m, cx), cx);
  }

  sendPost(cx) {
    const m = (this.items ?? [])[0];
    cx.spawn(async (cx) => {
      const id = m?.channelId ?? (await channels().catch(() => new Map())).get(this.tab);
      if (id) this.send({ channel: id }, this.post, (cx) => this.load(cx, true), cx);
    });
  }

  composer(id, state, focused, label, onSend) {
    const t = theme();
    return h_flex().id(id).gap(6).items_center().on_click((_e, cx) => cx.stop_propagation())
      .child(div().flex_1().min_w(0).h(28).px(8).flex().items_center().rounded(6).border_1().border_color(focused ? t.accent : t.border).bg(t.background).cursor_text()
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(Input.new(state).h_full().w_full().text_size(12).text_color(t.foreground)))
      .child(button(`${id}-send`, this.sending ? "Sending…" : label, (_e, cx) => onSend(cx), { primary: true, disabled: this.sending }));
  }

  async open(m) {
    let url = m.permalink;
    if (!url) url = (await api("chat.getPermalink", { channel: m.channelId, message_ts: m.ts }).catch(() => null))?.permalink;
    openUrl(url);
  }

  async toAgent(m) {
    const { cwd, on } = location(), repo = await repoInfo(cwd, on).catch(() => null);
    const task = `A Slack message from @${m.name} in #${m.channel}${m.permalink ? ` (${m.permalink})` : ""}: "${m.text.replace(/\s+/g, " ").slice(0, 2000)}". Work out what is being asked and handle it in this repository; ask me before anything irreversible.`;
    startHere({ task, name: `slack ${m.name}`.slice(0, 40), folder: repo?.root ?? cwd, on });
  }

  row(m, t) {
    const id = `${m.channelId}-${m.ts}`, open = this.expanded === id;
    return v_flex().id(`sl-${id}`).flex_none().mx(6).px(8).py(7).gap(3).rounded(7).cursor_pointer()
      .when(open, (e) => e.bg(t.selected)).hover((s) => s.bg(open ? t.selected : t.hover))
      .on_click((_e, cx) => this.expand(m, cx))
      .child(h_flex().gap(6).items_center().text_size(11.5)
        .child(div().font_semibold().truncate().child(m.name ?? ""))
        .when(this.tab === "mentions", (e) => e.child(div().text_color(t.dim).child(`#${m.channel ?? ""}`)))
        .child(div().flex_1())
        .when(m.replies > 0, (e) => e.child(div().text_size(10.5).text_color(t.accent).child(`${m.replies} replies`)))
        .child(div().text_size(10.5).text_color(t.dim).child(ago(Number(m.ts) * 1000))))
      .child(div().text_size(12).text_color(t.muted).when(!open, (e) => e.max_h(52).overflow_hidden()).child(m.text || " "))
      .when(open, (e) => {
        const thread = this.threads[id];
        return e
          .when(Array.isArray(thread) && thread.length > 0, (e) => e.child(v_flex().ml(4).pl(10).mt(4).gap(6).border_l(2).border_color(t.border).children(thread.map((r) =>
            v_flex().gap(1).child(h_flex().gap(6).text_size(11).child(div().font_semibold().child(str(r.name))).child(div().text_color(t.dim).child(ago(Number(r.ts) * 1000))))
              .child(div().text_size(12).text_color(t.muted).child(r.text || " "))))))
          .when(Boolean(thread?.error), (e) => e.child(div().text_size(11).text_color(t.blocked).child(str(thread.error))))
          .child(div().pt(6).child(this.composer(`sl-reply-${id}`, this.reply, this.typingReply, "Reply", (cx) => this.sendReply(cx))))
          .child(h_flex().pt(4).gap(5)
            .child(button(`sl-open-${id}`, "Open in Slack", () => this.open(m), { glyph: "external" }))
            .child(button(`sl-agent-${id}`, "Send to agent", () => this.toAgent(m), { glyph: "agent" })));
      });
  }

  render(cx) {
    if (configVersion() !== this.cfgv) this.reconfigure(cx);
    const t = theme(), items = this.items ?? [];
    const tabs = [{ id: "mentions", label: "Mentions" }, ...this.channels.slice(0, 4).map((c) => ({ id: c, label: `#${c.replace(/^#/, "")}` }))];
    const noToken = this.error === "no-token";
    return v_flex().size_full().min_h(0).text_color(t.foreground)
      .child(header("Slack", iconButton("sl-refresh", "refresh", "Refresh", (_e, cx) => this.load(cx, true), { busy: this.loading })))
      .child(segmented("sl-tab", tabs, this.tab, (id, cx) => { this.tab = id; this.items = null; this.expanded = null; this.load(cx); cx.notify(); }))
      .when(noToken, (e) => e.child(empty("Slack isn't connected yet. Add a user token (xoxp-) in Setup.", button("sl-setup", "Set up", () => openSetup(), { primary: true, glyph: "settings" }))))
      .when(!noToken && Boolean(this.error), (e) => e.child(errorBox(this.error)))
      .when(!noToken, (e) => e.child(items.length ? scrollArea("sl-list", items.map((m) => this.row(m, t)))
        : empty(this.items === null || this.loading ? "Loading…" : "Nothing here")))
      .when(!noToken && this.tab !== "mentions", (e) => e.child(div().flex_none().p(8).border_t(1).border_color(t.border)
        .child(this.composer("sl-post", this.post, this.typingPost, `Send to #${this.tab}`, (cx) => this.sendPost(cx)))));
  }
}

// Linear and Jira clients. Tokens come from config (see README): never stored here.
import { config, secret, cached } from "./ctx.js";

// Normalized issue: { id, key, title, url, state, stateKind, labels, updatedAt, body, branch }.
// stateKind: "todo" | "progress" | "done".

async function post(url, headers, body) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

export async function linearReady() {
  const cfg = await config();
  return Boolean(await secret(cfg.linear?.token));
}

const LINEAR_QUERY = (done) => `query($n: Int!) { viewer { assignedIssues(first: $n, orderBy: updatedAt, filter: { state: { type: { ${done ? "in" : "nin"}: ["completed", "canceled"] } } }) {
  nodes { id identifier title url branchName updatedAt description priorityLabel state { name type } labels { nodes { name } } } } } }`;

// state: open | closed (completed or canceled).
export function linearIssues(state = "open", ttl = 60000) {
  return cached(`linear:assigned:${state}`, ttl, async () => {
    const cfg = await config(), token = await secret(cfg.linear?.token);
    if (!token) throw new Error("Linear token not set");
    const r = await post("https://api.linear.app/graphql", { Authorization: token }, { query: LINEAR_QUERY(state === "closed"), variables: { n: cfg.linear?.limit ?? 50 } });
    if (r.errors?.length) throw new Error(r.errors[0].message);
    return r.data.viewer.assignedIssues.nodes.map((i) => ({
      id: i.identifier, uid: i.id, key: i.identifier, title: i.title, url: i.url, branch: i.branchName,
      state: i.state.name, stateKind: i.state.type === "started" ? "progress" : ["completed", "canceled"].includes(i.state.type) ? "done" : "todo",
      labels: [i.priorityLabel && i.priorityLabel !== "No priority" ? i.priorityLabel : null, ...i.labels.nodes.map((l) => l.name)].filter(Boolean),
      updatedAt: i.updatedAt, body: i.description ?? "",
    }));
  });
}

export async function jiraReady() {
  const j = (await config()).jira ?? {};
  return Boolean(j.site && (await secret(j.email)) && (await secret(j.token)));
}

// Plain text out of Atlassian Document Format.
export function adfText(node) {
  if (!node) return "";
  if (typeof node === "string") return node;
  if (node.type === "text") return node.text ?? "";
  const inner = (node.content ?? []).map(adfText).join("");
  return ["paragraph", "heading", "listItem", "codeBlock"].includes(node.type) ? inner + "\n" : inner;
}

// state: open (jira.jql) | closed (your issues in a Done category).
export function jiraIssues(state = "open", ttl = 60000) {
  return cached(`jira:assigned:${state}`, ttl, async () => {
    const j = (await config()).jira ?? {};
    const [email, token] = await Promise.all([secret(j.email), secret(j.token)]);
    if (!j.site || !email || !token) throw new Error("Jira site, email or token not set");
    const site = j.site.replace(/\/+$/, "");
    const jql = state === "closed" ? "assignee = currentUser() AND statusCategory = Done ORDER BY updated DESC"
      : j.jql ?? "assignee = currentUser() AND statusCategory != Done ORDER BY updated DESC";
    const params = new URLSearchParams({ jql,
      maxResults: String(j.limit ?? 50), fields: "summary,status,priority,labels,updated,description" });
    const r = await fetch(`${site}/rest/api/3/search/jql?${params}`, { headers: { Accept: "application/json", Authorization: `Basic ${btoa(`${email}:${token}`)}` } });
    if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 200)}`);
    return ((await r.json()).issues ?? []).map((i) => {
      const cat = i.fields.status?.statusCategory?.key;
      return {
        id: i.key, key: i.key, title: i.fields.summary, url: `${site}/browse/${i.key}`, branch: null,
        state: i.fields.status?.name ?? "", stateKind: cat === "indeterminate" ? "progress" : cat === "done" ? "done" : "todo",
        labels: [i.fields.priority?.name, ...(i.fields.labels ?? [])].filter(Boolean), updatedAt: i.fields.updated, body: adfText(i.fields.description).trim(),
      };
    });
  });
}

// Connection tests for Setup: resolve with who the token belongs to, or reject with why.
export async function testLinear(token) {
  const r = await post("https://api.linear.app/graphql", { Authorization: token }, { query: "{ viewer { name email } }" });
  if (r.errors?.length) throw new Error(r.errors[0].message);
  return `${r.data.viewer.name} (${r.data.viewer.email})`;
}

export async function testJira(site, email, token) {
  const r = await fetch(`${site.replace(/\/+$/, "")}/rest/api/3/myself`, { headers: { Accept: "application/json", Authorization: `Basic ${btoa(`${email}:${token}`)}` } });
  if (!r.ok) throw new Error(r.status === 401 ? "401: wrong email or API token" : `${r.status} ${(await r.text()).slice(0, 160)}`);
  const me = await r.json();
  return `${me.displayName}${me.emailAddress ? ` (${me.emailAddress})` : ""}`;
}

export async function testSlack(token) {
  const r = await (await fetch("https://slack.com/api/auth.test", { headers: { Authorization: `Bearer ${token}` } })).json();
  if (!r.ok) throw new Error(r.error);
  if (!token.startsWith("xoxp-")) return `${r.user} @ ${r.team} (not a user token: mentions search needs xoxp-)`;
  return `${r.user} @ ${r.team}`;
}

// Comments for the detail pane: [{ author, at, body }] (body is Markdown).
export async function linearComments(uid) {
  const token = await secret((await config()).linear?.token);
  const r = await post("https://api.linear.app/graphql", { Authorization: token },
    { query: "query($id: String!) { issue(id: $id) { comments(first: 50) { nodes { body createdAt user { name } } } } }", variables: { id: uid } });
  if (r.errors?.length) throw new Error(r.errors[0].message);
  return r.data.issue.comments.nodes.map((c) => ({ author: c.user?.name ?? "someone", at: c.createdAt, body: c.body })).reverse();
}

export async function jiraComments(key) {
  const j = (await config()).jira ?? {};
  const [email, token] = await Promise.all([secret(j.email), secret(j.token)]);
  const r = await fetch(`${j.site.replace(/\/+$/, "")}/rest/api/3/issue/${encodeURIComponent(key)}/comment?orderBy=created&maxResults=50`,
    { headers: { Accept: "application/json", Authorization: `Basic ${btoa(`${email}:${token}`)}` } });
  if (!r.ok) throw new Error(`${r.status}`);
  return ((await r.json()).comments ?? []).map((c) => ({ author: c.author?.displayName ?? "someone", at: c.created, body: adfText(c.body).trim() }));
}

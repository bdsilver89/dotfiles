// Linear and Jira clients. Tokens come from config (see README): never stored here.
import { config, secret, cached } from "./ctx.js";

// Normalized issue: { id, key, title, url, state, stateKind, labels, updatedAt, body, branch }.
// stateKind: "todo" | "progress" | "done".

// A response as JSON, or an error that says what came back instead. A web page
// where JSON belongs (a JSON parse error about "<") almost always means the
// URL points at the site, not its API.
export async function readJson(r, service, url) {
  const text = await r.text(), page = /^\s*</.test(text);
  if (!r.ok) {
    if (r.status === 401) throw new Error(`${service}: 401 Unauthorized. Check the email and API token.`);
    throw new Error(`${service}: HTTP ${r.status}${page ? " (a web page, not the API)" : `: ${text.slice(0, 160)}`}`);
  }
  if (page) throw new Error(`${service} returned a web page instead of JSON (${url}).${service === "Jira" ? " Set Site to just https://yourcompany.atlassian.net, with no path after it." : ""}`);
  try { return JSON.parse(text); } catch { throw new Error(`${service} sent a response that isn't JSON: ${text.slice(0, 120)}`); }
}

// Just the scheme and host: a site copied from the browser often carries a path
// (/jira/software/projects/…), which turns API calls into web pages.
export function jiraOrigin(site) {
  const m = /^\s*(https?:\/\/[^/?#\s]+)/i.exec(site ?? "");
  return m ? m[1].toLowerCase() : (site ?? "").trim().replace(/\/+$/, "");
}

const jiraAuth = (email, token) => ({ Accept: "application/json", Authorization: `Basic ${btoa(`${email}:${token}`)}` });

async function post(url, headers, body, service = "Linear") {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
  return readJson(r, service, url);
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
    const site = jiraOrigin(j.site);
    const jql = state === "closed" ? "assignee = currentUser() AND statusCategory = Done ORDER BY updated DESC"
      : j.jql ?? "assignee = currentUser() AND statusCategory != Done ORDER BY updated DESC";
    const params = new URLSearchParams({ jql,
      maxResults: String(j.limit ?? 50), fields: "summary,status,priority,labels,updated,description" });
    const url = `${site}/rest/api/3/search/jql?${params}`;
    const data = await readJson(await fetch(url, { headers: jiraAuth(email, token) }), "Jira", url);
    return (data.issues ?? []).map((i) => {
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
  const url = `${jiraOrigin(site)}/rest/api/3/myself`;
  const me = await readJson(await fetch(url, { headers: jiraAuth(email, token) }), "Jira", url);
  return `${me.displayName}${me.emailAddress ? ` (${me.emailAddress})` : ""}`;
}

export async function testSlack(token) {
  const r = await readJson(await fetch("https://slack.com/api/auth.test", { headers: { Authorization: `Bearer ${token}` } }), "Slack", "auth.test");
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
  const url = `${jiraOrigin(j.site)}/rest/api/3/issue/${encodeURIComponent(key)}/comment?orderBy=created&maxResults=50`;
  const data = await readJson(await fetch(url, { headers: jiraAuth(email, token) }), "Jira", url);
  return (data.comments ?? []).map((c) => ({ author: c.author?.displayName ?? "someone", at: c.created, body: adfText(c.body).trim() }));
}

// Jira credentials from config, or throws with what's missing.
export async function jiraCreds() {
  const j = (await config()).jira ?? {};
  const [email, token] = await Promise.all([secret(j.email), secret(j.token)]);
  if (!j.site || !email || !token) throw new Error("Jira isn't set up: add the site, email and API token in Setup.");
  return { site: jiraOrigin(j.site), email, token };
}

// One Jira REST call: GET by default, JSON in and out. Transitions answer 204 with no body.
export async function jira(path, { method = "GET", body } = {}) {
  const { site, email, token } = await jiraCreds();
  const url = `${site}${path}`;
  const r = await fetch(url, { method, headers: { ...jiraAuth(email, token), ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  if (r.status === 204) return null;
  return readJson(r, "Jira", url);
}

// One Linear GraphQL call with the configured key.
export async function linear(query, variables = {}) {
  const token = await secret((await config()).linear?.token);
  if (!token) throw new Error("Linear isn't set up: add an API key in Setup.");
  const r = await post("https://api.linear.app/graphql", { Authorization: token }, { query, variables });
  if (r.errors?.length) throw new Error(`Linear: ${r.errors[0].message}`);
  return r.data;
}

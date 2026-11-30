// Changing issues at their source: comment, assign to me, priority, create.
// GitHub through gh (where it's logged in), Jira's REST API, Linear's GraphQL.
import { gh, ghHost, cached } from "./ctx.js";
import { jira, linear, jiraCreds } from "./trackers.js";

async function ghRun(args) {
  const h = await ghHost();
  const r = await gh(h.cwd, args, h.on);
  if (!r.ok) throw new Error(r.err || `gh ${args[0]} failed`);
  return r.out;
}

// Plain text as Atlassian Document Format: blank lines separate paragraphs.
const adf = (text) => ({
  type: "doc", version: 1,
  content: String(text).split(/\n{2,}/).map((p) => ({ type: "paragraph", content: p ? [{ type: "text", text: p }] : [] })),
});

const jiraMe = () => cached("jira:me", 3600000, async () => (await jira("/rest/api/3/myself")).accountId);
const linearMe = () => cached("linear:me", 3600000, async () => (await linear("{ viewer { id } }")).viewer.id);

export async function comment(item, text) {
  if (item.source === "jira") return jira(`/rest/api/3/issue/${encodeURIComponent(item.key)}/comment`, { method: "POST", body: { body: adf(text) } });
  if (item.source === "linear") return linear(`mutation($id: String!, $b: String!) { commentCreate(input: { issueId: $id, body: $b }) { success } }`, { id: item.uid, b: text });
  return ghRun([item.kind === "pr" ? "pr" : "issue", "comment", String(item.number), "-R", item.slug, "--body", text]);
}

export async function assignToMe(item) {
  if (item.source === "jira") return jira(`/rest/api/3/issue/${encodeURIComponent(item.key)}/assignee`, { method: "PUT", body: { accountId: await jiraMe() } });
  if (item.source === "linear") return linear(`mutation($id: String!, $a: String!) { issueUpdate(id: $id, input: { assigneeId: $a }) { success } }`, { id: item.uid, a: await linearMe() });
  return ghRun([item.kind === "pr" ? "pr" : "issue", "edit", String(item.number), "-R", item.slug, "--add-assignee", "@me"]);
}

// [{ id, name }] for the item's source; none for GitHub.
export async function priorities(item) {
  if (item.source === "jira") return cached("jira:priorities", 3600000, async () => (await jira("/rest/api/3/priority")).map((p) => ({ id: String(p.id), name: p.name })));
  if (item.source === "linear") return [{ id: "1", name: "Urgent" }, { id: "2", name: "High" }, { id: "3", name: "Medium" }, { id: "4", name: "Low" }, { id: "0", name: "No priority" }];
  return [];
}

export async function setPriority(item, p) {
  if (item.source === "jira") return jira(`/rest/api/3/issue/${encodeURIComponent(item.key)}`, { method: "PUT", body: { fields: { priority: { id: p.id } } } });
  if (item.source === "linear") return linear(`mutation($id: String!, $p: Int!) { issueUpdate(id: $id, input: { priority: $p }) { success } }`, { id: item.uid, p: Number(p.id) });
}

// Creates an issue; resolves with { key, url }.
export async function createIssue({ source, title, body, slug, project, type, teamId }) {
  if (source === "jira") {
    const { site } = await jiraCreds();
    const r = await jira("/rest/api/3/issue", { method: "POST", body: { fields: {
      project: { key: project }, summary: title, issuetype: { name: type || "Task" }, ...(body ? { description: adf(body) } : {}) } } });
    return { key: r.key, url: `${site}/browse/${r.key}` };
  }
  if (source === "linear") {
    const r = await linear(`mutation($t: String!, $title: String!, $d: String) { issueCreate(input: { teamId: $t, title: $title, description: $d }) { issue { identifier url } } }`,
      { t: teamId, title, d: body || null });
    return { key: r.issueCreate.issue.identifier, url: r.issueCreate.issue.url };
  }
  const url = (await ghRun(["issue", "create", "-R", slug, "--title", title, "--body", body || ""])).trim().split("\n").pop();
  return { key: `#${/\/(\d+)$/.exec(url)?.[1] ?? ""}`, url };
}

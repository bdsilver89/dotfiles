// Boards from Jira (agile boards, their sprints and column layout) and Linear
// (teams and their active cycle, columns by workflow state), in one shape:
// { columns: [{ name, cards }], ... }, cards: { id, key, title, url, status,
// assignee, mine, priority, type, body, uid, branch }.
import { cached, invalidate } from "./ctx.js";
import { jira, linear, adfText } from "./trackers.js";

const TTL = 30000;
const FIELDS = "summary,status,assignee,priority,issuetype,description";

// ── Jira ──────────────────────────────────────────────────────────────────
export function jiraBoards() {
  return cached("board:jira:list", 300000, async () => {
    const r = await jira("/rest/agile/1.0/board?maxResults=50");
    return (r.values ?? []).map((b) => ({ id: String(b.id), name: b.name, type: b.type, project: b.location?.projectKey ?? b.location?.displayName ?? "" }));
  });
}

// Active and upcoming sprints of a scrum board ([] for kanban).
export function jiraSprints(board) {
  if (board.type !== "scrum") return Promise.resolve([]);
  return cached(`board:jira:sprints:${board.id}`, 120000, async () => {
    const r = await jira(`/rest/agile/1.0/board/${board.id}/sprint?state=active,future&maxResults=20`);
    return (r.values ?? []).map((s) => ({ id: String(s.id), name: s.name, state: s.state, start: s.startDate, end: s.endDate, goal: s.goal }));
  });
}

export function jiraBoard(board, sprintId, force = false) {
  const key = `board:jira:${board.id}:${sprintId ?? "-"}`;
  if (force) invalidate(key);
  return cached(key, TTL, async () => {
    const [config, me] = await Promise.all([
      jira(`/rest/agile/1.0/board/${board.id}/configuration`),
      jira("/rest/api/3/myself").catch(() => null),
    ]);
    const path = sprintId
      ? `/rest/agile/1.0/board/${board.id}/sprint/${sprintId}/issue?maxResults=200&fields=${FIELDS}`
      // Kanban, or a scrum board with no sprint: open issues plus what closed lately.
      : `/rest/agile/1.0/board/${board.id}/issue?maxResults=200&fields=${FIELDS}&jql=${encodeURIComponent("statusCategory != Done OR updated >= -14d")}`;
    const r = await jira(path);
    const columns = (config.columnConfig?.columns ?? []).map((c) => ({ name: c.name, statuses: new Set((c.statuses ?? []).map((s) => String(s.id))), cards: [] }));
    const other = { name: "Other", statuses: new Set(), cards: [] };
    for (const i of r.issues ?? []) {
      const f = i.fields ?? {};
      const card = {
        id: i.key, key: i.key, title: f.summary ?? "", status: f.status?.name ?? "", statusId: String(f.status?.id ?? ""),
        assignee: f.assignee?.displayName ?? null, mine: Boolean(me && f.assignee?.accountId === me.accountId),
        priority: f.priority?.name ?? null, type: f.issuetype?.name ?? null, body: adfText(f.description).trim(),
        url: /^https?:\/\/[^/]+/.exec(i.self ?? "") ? `${/^https?:\/\/[^/]+/.exec(i.self)[0]}/browse/${i.key}` : null, branch: null,
      };
      (columns.find((c) => c.statuses.has(card.statusId)) ?? other).cards.push(card);
    }
    if (other.cards.length) columns.push(other);
    return { columns };
  });
}

// A board's columns in its own order, each with the status ids it holds.
export function jiraColumns(board) {
  return cached(`board:jira:cols:${board.id}`, 300000, async () => {
    const config = await jira(`/rest/agile/1.0/board/${board.id}/configuration`);
    return (config.columnConfig?.columns ?? []).map((c) => ({ name: c.name, statuses: new Set((c.statuses ?? []).map((s) => String(s.id))) }));
  });
}

export async function jiraMoves(key) {
  const r = await jira(`/rest/api/3/issue/${encodeURIComponent(key)}/transitions`);
  return (r.transitions ?? []).map((t) => ({ id: String(t.id), name: t.name, to: t.to?.name ?? t.name, done: t.to?.statusCategory?.key === "done" }));
}

// Closes a Jira issue through a transition into a Done-category status.
export async function jiraClose(key) {
  const moves = await jiraMoves(key);
  const done = moves.find((m) => m.done);
  if (!done) throw new Error(`${key} has no transition to a Done status from where it is now.`);
  await jiraMove(key, done.id);
  return done.to;
}

// Marks a Linear issue completed (its team's first "completed" state).
export async function linearClose(uid) {
  const d = await linear(`query($id: String!) { issue(id: $id) { team { states { nodes { id name type position } } } } }`, { id: uid });
  const state = d.issue.team.states.nodes.filter((s) => s.type === "completed").sort((a, b) => a.position - b.position)[0];
  if (!state) throw new Error("This team has no completed state.");
  await linearMove(uid, state.id);
  return state.name;
}

export async function jiraMove(key, transitionId) {
  await jira(`/rest/api/3/issue/${encodeURIComponent(key)}/transitions`, { method: "POST", body: { transition: { id: transitionId } } });
  invalidate("board:jira:");
}

// ── Linear ────────────────────────────────────────────────────────────────
const ORDER = { triage: 0, backlog: 1, unstarted: 2, started: 3, completed: 4, canceled: 5 };
const ISSUE = "id identifier title url branchName priorityLabel description state { id name type } assignee { id name }";

export function linearTeams() {
  return cached("board:linear:teams", 300000, async () => {
    const d = await linear(`{ viewer { id } teams(first: 50) { nodes { id key name activeCycle { id number name startsAt endsAt }
      states { nodes { id name type position } } } } }`);
    return {
      me: d.viewer.id,
      teams: d.teams.nodes.map((t) => ({
        id: t.id, name: `${t.key} · ${t.name}`, type: "linear", cycle: t.activeCycle,
        states: t.states.nodes.filter((s) => s.type !== "canceled").sort((a, b) => (ORDER[a.type] ?? 9) - (ORDER[b.type] ?? 9) || a.position - b.position),
      })),
    };
  });
}

export function linearBoard(team, me, force = false) {
  const key = `board:linear:${team.id}:${team.cycle?.id ?? "-"}`;
  if (force) invalidate(key);
  return cached(key, TTL, async () => {
    const d = team.cycle
      ? (await linear(`query($id: String!) { cycle(id: $id) { issues(first: 200) { nodes { ${ISSUE} } } } }`, { id: team.cycle.id })).cycle.issues.nodes
      : (await linear(`query($id: String!) { team(id: $id) { issues(first: 150, filter: { state: { type: { nin: ["canceled"] } } }, orderBy: updatedAt) { nodes { ${ISSUE} } } } }`, { id: team.id })).team.issues.nodes;
    const columns = team.states.map((s) => ({ name: s.name, stateId: s.id, cards: [] }));
    for (const i of d) {
      const card = {
        id: i.identifier, key: i.identifier, uid: i.id, title: i.title ?? "", status: i.state?.name ?? "", url: i.url, branch: i.branchName,
        assignee: i.assignee?.name ?? null, mine: i.assignee?.id === me,
        priority: i.priorityLabel && i.priorityLabel !== "No priority" ? i.priorityLabel : null, type: null, body: i.description ?? "",
      };
      columns.find((c) => c.stateId === i.state?.id)?.cards.push(card);
    }
    return { columns };
  });
}

export const linearMoves = (team) => team.states.map((s) => ({ id: s.id, name: s.name, to: s.name }));

export async function linearMove(uid, stateId) {
  await linear(`mutation($id: String!, $s: String!) { issueUpdate(id: $id, input: { stateId: $s }) { success } }`, { id: uid, s: stateId });
  invalidate("board:linear:");
}

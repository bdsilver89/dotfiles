// The first message an agent gets for a work item.
const flat = (s, n) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

export function taskFor(item, kind = "work") {
  const ref = item.source === "github" || item.source === "prs" || item.kind === "pr" ? `#${item.number}` : item.key;
  const R = item.slug ? ` -R ${item.slug}` : "";
  if (item.kind === "pr") {
    if (kind === "comments") return `Address the review comments on pull request ${ref} "${item.title}" (${item.url}). Read them with \`gh pr view ${item.number}${R} --comments\`. Make the requested changes, commit them, and summarize what you changed per comment. Do not push.`;
    if (kind === "ci") return `CI is failing on pull request ${ref} "${item.title}" (${item.url}). Inspect it with \`gh pr checks ${item.number}${R}\` and \`gh run view <run-id> --log-failed\`, find the root cause, fix it, and commit. Do not push.`;
    return `Review pull request ${ref} "${item.title}" (${item.url}). Read it with \`gh pr view ${item.number}${R}\` and \`gh pr diff ${item.number}${R}\`. List concrete problems ordered by severity, with file:line references. Do not push or comment on GitHub.`;
  }
  const read = item.source === "github" ? ` Read the full issue with \`gh issue view ${item.number}${R} --comments\`.` : "";
  const body = item.body ? ` Description: ${flat(item.body, 1500)}` : "";
  return `Work on ${ref}: "${item.title}" (${item.url}).${read}${body} Plan the change, implement it with tests, and commit on this branch. Do not push.`;
}

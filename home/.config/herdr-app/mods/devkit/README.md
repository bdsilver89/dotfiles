# devkit

Developer panels for the `developer` layout (`layouts/developer.json`): Files,
Changes, PRs, Issues, CI and Slack in a right-hand panel, and a status bar with
branch, PR and check state. Every panel follows the focused pane's repo.

## Panels

- **Files**: gitignore-aware tree (`git ls-files`), change markers that roll up
  to folders, path filter, preview, open in a pane, edit in a split (`editor`).
- **Changes**: Working / Staged / Branch (vs the merge base with
  `origin/<default>`), per-file stage toggles, unified or side-by-side diff,
  diff in a pane, commit staged changes.
- **Inbox**: across all repos, review requests, your open PRs (failing checks,
  changes requested, conflicts, ready to merge), issues assigned to you
  (GitHub, Linear, Jira) and unread GitHub notifications. New items get a dot,
  the top bar counts what needs you, and the status bar toasts new ones.
- **PRs**: mine / review / all, by open / merged / closed. Review in Herdr
  (Details has Conversation, Files and Checks tabs; Checks groups every check
  by outcome with logs, watch, rerun failed and fix with agent;
  "Review here": diff per file, inline threads you can resolve, click a line
  to add a pending comment, reply, then submit the pending comments with
  Comment / Approve / Request changes as one review), or start an agent
  to review, address comments or fix CI in the PR's worktree. Merged or closed
  PRs with a worktree offer "Remove worktree" (and "Clean up" for all of them).
- **Boards** ("Sprint board" / "Cycle board" in Issues, or the palette): a tab
  with a Jira board's columns for the active or next sprint (kanban boards show
  open and recently closed issues), or a Linear team's active cycle by state.
  Cards open details, start work in a worktree, show their agent, and move
  between columns (Jira transitions, Linear states). The board button opens a
  picker: recent boards first, and typing searches every Jira board by name on
  the server (Linear: your teams). The filter box narrows cards by key, title,
  assignee, type or status; "Only mine" shows yours.
- **Issues**: GitHub (this repo), Linear and Jira (assigned to you). "Start in
  worktree" creates a branch named after the issue under `worktrees.directory`
  (from settings.json) and starts an agent with the issue as its task.
- **CI**: GitHub Actions runs for this branch or all branches. Jobs, logs, watch,
  rerun failed, fix with an agent, and a toast when a run on your branch ends.
- **Slack**: mentions plus `slack.channels`. Expand a message for its thread
  and a reply box; channel tabs have a composer. Open in Slack or send to an agent.

Issues and PRs show the agent working on them (found by branch, or by the tab
"Start here" opened) with a "Go to agent" button. Start buttons use the agent
picked in the row's agent chips; the pick is remembered.

## Setup

Click the gear at the top right (or the palette's "Developer: set up
integrations", or a panel's Set up button). It shows the GitHub login, tests
Linear, Jira and Slack credentials, and saves:

- tokens to the system keyring (macOS Keychain service `herdr-devkit`;
  `secret-tool` on Linux), referenced from config as `{ "keyring": "linear-token" }`;
- everything else (Jira site and email, Slack channels, agent, editor) to
  `~/.config/herdr-app/devkit.json`, which is per machine and not in dotfiles.

Panels reload when you save. "Forget token" removes the keyring entry and goes
back to the environment variable default.

## Config

`config.json` (here, tracked) is merged one section deep with
`~/.config/herdr-app/devkit.json` (per machine, not linked). Put
machine-specific values such as `jira.site` in the latter.

Secrets are never stored. Each one is `{ "env": "NAME" }` (read through your
login shell, since Herdr itself runs with launchd's environment),
`{ "command": ["security", "find-generic-password", "-s", "linear", "-w"] }`,
or a literal string.

| Key | Default |
|---|---|
| `agent` | `null`: the most-used installed agent from Herdr's menu; or an argv like `["claude"]` |
| `base_branch` | `null`: origin's default branch |
| `editor` | `["nvim"]` |
| `linear.token` | `$LINEAR_API_KEY` (personal API key) |
| `jira.site`, `jira.email`, `jira.token`, `jira.jql` | `null`, `$JIRA_EMAIL`, `$JIRA_API_TOKEN`, your open issues |
| `slack.token`, `slack.channels` | `$SLACK_TOKEN` (xoxp user token: search:read, channels:history, groups:history, channels:read, groups:read, users:read), `[]` (up to 4 shown) |

GitHub uses the `gh` CLI's own login.

## Keys

The palette has a "Developer" group. To bind keys, add to your `keys.json`:

```json
"layout:developer": { "cmd-shift-b": "devkit.toggle", "cmd-shift-g": "devkit.changes", "cmd-shift-r": "devkit.prs" }
```

Commands: `devkit.toggle`, `devkit.files`, `devkit.changes`, `devkit.prs`,
`devkit.issues`, `devkit.ci`, `devkit.slack`.

## Developing

This folder is symlinked into `~/.config/herdr-app/mods/devkit` by mise. Herdr's
watcher doesn't follow the symlink, so edits here don't hot-reload: run
"Developer: reload devkit" from the palette (`devkit.reload`) to pick them up. Virtual-list rows
can't carry handlers (`on_click` throws there): use the list's `on_item_click`.

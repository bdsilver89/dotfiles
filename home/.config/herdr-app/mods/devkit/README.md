# devkit

Developer panels for the `developer` layout (`layouts/developer.json`): Files,
Changes, PRs, Issues, CI and Slack in a right-hand panel, and a status bar with
branch, PR and check state. Every panel follows the focused pane's repo.

## Work

**Work** in the top bar (or "Developer: work") opens one tab for every work
item: **Inbox** (review requests, your PRs that need you, assigned issues,
notifications across all repos), **Pull requests**, **GitHub issues**, **Linear**
and **Jira**. Each source has saved views (number keys pick them): PRs mine /
review requested / all / merged / closed; issues open / assigned / all repos /
closed; Linear assigned / active cycle / closed; Jira assigned / sprint /
closed, plus your own queries (`jira.views: [{ name, jql }]`,
`github.views: [{ name, query }]` in config). Repo views follow the space's
terminals and name the repository they read.

**Agents** lists every agent on every machine, grouped Needs you / Done /
Working / Idle. Its drawer shows where the agent is, the issue it's for and
the tail of its terminal; message it (or use a quick prompt, `prompts` in
config); Go to, Peek or Stop it; and land its work: Review changes, have the
agent open the PR or open it from the commits, Merge / Auto-merge / Ready for
review, then Clean up the worktree once merged. Two opt-in switches in the
Agents view send feedback by themselves: **CI failures → agent** (when a PR's
checks fail) and **reviews → agent** (new review feedback), to the agent on
that PR's branch, once per event and only when it isn't busy. PRs get the same merge
actions plus Close PR, and merged or closed PRs with a worktree offer cleanup.

**List** groups items by status; **Board** shows columns (a Jira board's own
columns for the sprint view; pick the board from its button, with search).
**Has workspace** keeps only items an agent or space is already on; **Only
mine** (`a`, remembered) keeps issues assigned to you in views that show
everyone's, such as a Jira sprint or a JQL view.

**New issue** (`n`) creates a GitHub issue in this space's repo, a Jira issue
(project and type, remembered) or a Linear issue (team).

Selecting an item opens a drawer: comment (`c`, at the bottom), Assign me,
Priority (Jira's list, Linear's levels), Close issue, Start (a composer to confirm agent, worktree
or this checkout, branch, base and task), Go to agent, Address comments / Fix
CI for PRs, Move (Jira transitions, Linear states), Open, Pane, and the full
details (PRs: Conversation, Files with inline review, Checks).

Keys: `j`/`k` move, `h`/`l` board columns, `Enter` open, `Esc` close, `/`
filter, `a` only mine, `1`-`9` views, `[` `]` source, `b` list/board, `w` has workspace,
`s` start, `g` go to agent, `o` open in browser, `m` move, `d` details pane,
`r` refresh.

## Side panel

For the branch you're on: **Changes**, **Files** (gitignore-aware tree, previews, Markdown),
**CI** (this branch's runs, logs, rerun, fix with agent) and **Slack**. The
status bar names the branch, the issue it was started for, its PR and checks.

**Changes** shows Working, Staged, Branch (against its merge base) or
Commits (the branch's commits, one at a time), unified or side by side:

- Changed words within a line are marked.
- **Show whole files** and **Hide whitespace** in the header (also in a diff pane).
- The tick beside a file marks it viewed and opens the next one; a tick
  clears when that file's changes change.
- **Mark reviewed** (Branch) records the checkout as it is, uncommitted
  changes included; **Since review** then shows only what changed after.
  Handy for following an agent's progress.
- Click a hunk's `@@` header to stage it alone (Working) or unstage it (Staged).
- Stage or unstage whole files with their checkbox, and commit below.
- Click a changed line to leave a note; **Send to agent** delivers them all,
  with file:line and code, to the agent on that branch.

## Per-repo setup and actions

A `.devkit.json` at a repo's root (commit it to share it) says how to set up
a new worktree and which commands to keep at hand:

```json
{
  "setup": ["pnpm install"],
  "copy": [".env", ".env.local"],
  "actions": [
    { "name": "Dev", "command": "pnpm dev" },
    { "name": "Test", "command": "pnpm test", "place": "down" }
  ]
}
```

- When Work starts an agent in a new worktree, `copy` brings those files over
  from the main checkout (they're usually gitignored) and `setup` runs there
  through your login shell, so mise/nvm tools are on the PATH, before the
  agent starts. Toasts say how it went; the agent starts even if setup fails.
- The ▶ button at the top right (or "Developer: run…") lists the actions. Each
  runs in a new tab (`"place": "tab"`, the default) or a split (`"right"`,
  `"down"`) at the repo, through your login shell, and the terminal stays
  open on a shell when the command ends. The menu can also run setup again,
  and create or edit `.devkit.json`.
- For a repo you can't commit to, put the same keys in
  `~/.config/herdr-app/devkit.json` under `"projects": { "owner/repo": { … } }`
  (or the repo's folder name); they win over the file's, key by key.

## Go to file and search

**Go to file** ("Developer: go to file") opens any file of the focused
pane's repo by a few letters of its path: words in any order (`dk main`
finds `devkit/main.js`), `:12` for a line. With nothing typed, recently
opened files come first. Enter opens it beside the focused pane (Markdown in
the document viewer), Cmd/Ctrl+Enter in your editor.

**Search** (a side panel tab, or "Developer: search in project") runs
ripgrep on the repo's machine (`git grep` where rg isn't installed), with
match case, whole word and regex toggles and an include glob (`src/**`,
`!*.test.*`). Hidden files are searched, `.gitignore`d ones aren't. Results
group by file; click a match to open it at its line.

## Documents

A Markdown viewer as a pane, for reading (and reviewing) what agents write:
plans, specs, READMEs. Open it from a Markdown file in Files or Changes, by
Cmd/Ctrl-clicking a `.md` path in a terminal, or with "Developer: documents"
(the repo's Markdown files, changed ones first).

- An outline that jumps to headings, a Source toggle, and links that open the
  next document in place (Back returns); `#anchors` jump within it.
- It reloads as the file changes, so an agent's edits appear as they're made.
- Select a passage and type a note, or type one with nothing selected for the
  whole document. Notes stay highlighted, follow their passage as the file
  changes, and **Send** delivers them all, quoted with line numbers, to the
  agent on that branch (or starts one).

Terminal links: Markdown always opens in the viewer. Other paths open in the
file view at their `:line` when the terminal is on another machine, where
Herdr has nowhere to open them, or everywhere with `"links": "all"`.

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
| `links` | `"markdown"`: Cmd/Ctrl-clicked `.md` paths open in the viewer (and remote files in the file view); `"all"`: every file opens in the file view |
| `linear.token` | `$LINEAR_API_KEY` (personal API key) |
| `jira.site`, `jira.email`, `jira.token`, `jira.jql` | `null`, `$JIRA_EMAIL`, `$JIRA_API_TOKEN`, your open issues |
| `slack.token`, `slack.channels` | `$SLACK_TOKEN` (xoxp user token: search:read, channels:history, groups:history, channels:read, groups:read, users:read), `[]` (up to 4 shown) |

GitHub uses the `gh` CLI's own login.

## Keys

The palette has a "Developer" group. **"Developer: set up keys"** gives each
command the first free key on that computer and, when you confirm, adds them
to `keys.json` under `layout:developer` (so they only apply in this layout).
It checks every existing binding, terminal ones included, so it won't take
a key Herdr or you already use. On macOS it tries Cmd keys; on Windows and
Linux Ctrl+Shift ones, since plain Ctrl+letters belong to the shell, Ctrl+Alt
is AltGr on Windows, and Ctrl+Shift+F is Herdr's find in terminal:

| Command | macOS | Windows / Linux |
|---|---|---|
| Go to file | `cmd-o` (else `cmd-shift-o`) | `ctrl-shift-o` (else `ctrl-shift-y`) |
| Search in project | `cmd-shift-f` (else `cmd-alt-f`) | `ctrl-shift-s` (else `ctrl-shift-h`) |
| Work tab | `cmd-shift-j` | `ctrl-shift-j` (else `ctrl-shift-u`) |
| Changes panel | `cmd-shift-g` | `ctrl-shift-g` |
| Side panel | `cmd-shift-b` | `ctrl-shift-b` |
| Run an action | `cmd-shift-r` | `ctrl-shift-r` |
| Documents | `cmd-shift-m` | `ctrl-shift-m` |

Or bind them yourself, e.g.:

```json
"layout:developer": { "ctrl-shift-o": "devkit.goto", "ctrl-shift-s": "devkit.search" }
```

Commands: `devkit.work`, `devkit.work-inbox`, `devkit.work-prs`,
`devkit.work-jira`, `devkit.work-linear`, `devkit.toggle`, `devkit.files`,
`devkit.changes`, `devkit.ci`, `devkit.slack`, `devkit.goto`, `devkit.search`,
`devkit.docs`, `devkit.actions`, `devkit.keys`, `devkit.setup`, `devkit.reload`.

## Developing

This folder is symlinked into `~/.config/herdr-app/mods/devkit` by mise. Herdr's
watcher doesn't follow the symlink, so edits here don't hot-reload: run
"Developer: reload devkit" from the palette (`devkit.reload`) to pick them up. Virtual-list rows
can't carry handlers (`on_click` throws there): use the list's `on_item_click`.

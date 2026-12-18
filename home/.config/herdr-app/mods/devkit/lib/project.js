// Per-repo settings: `.devkit.json` at the repo root (commit it to share), and
// `projects["owner/repo" or name]` in devkit.json (this machine). The machine's
// entry wins per key.
//   {
//     "setup": ["pnpm install"],          run in a new worktree before its agent starts
//     "copy": [".env", ".env.local"],     copied into a new worktree from the main checkout
//     "actions": [{ "name": "Dev", "command": "pnpm dev", "place": "tab" | "right" | "down" }]
//   }
import { readTextFile, notify, run } from "./host.js";
import { config, sh, ps, isWindows } from "./ctx.js";

export const FILE = ".devkit.json";
const list = (v) => (Array.isArray(v) ? v : v ? [v] : []).map(String).filter(Boolean);

export async function projectConfig(repo, at = repo?.root) {
  if (!repo) return { setup: [], copy: [], actions: [], file: null };
  const [text, cfg] = await Promise.all([readTextFile(`${at}/${FILE}`, { on: repo.on }).catch(() => null), config()]);
  let own = {}, error = null;
  try { own = text ? JSON.parse(text) : {}; } catch (e) { error = `${FILE}: ${e.message}`; }
  const local = cfg.projects?.[repo.slug] ?? cfg.projects?.[repo.name] ?? {};
  const merged = { ...own, ...local };
  return {
    setup: list(merged.setup), copy: list(merged.copy),
    actions: (Array.isArray(merged.actions) ? merged.actions : []).filter((a) => a?.name && a?.command)
      .map((a) => ({ name: String(a.name), command: String(a.command), place: ["right", "down"].includes(a.place) ? a.place : "tab" })),
    file: text != null ? `${at}/${FILE}` : null, error,
  };
}

// A command through the login shell (Herdr's own environment lacks the PATH
// that mise, nvm and friends set up), or PowerShell on Windows.
function shell(command, cwd, on, timeout) {
  if (!on && isWindows()) return ps(command, [], { cwd, timeout });
  return sh("/bin/sh", ["-c", 'cd "$1" && exec "${SHELL:-/bin/sh}" -lc "$2"', "sh", cwd, command], { on, timeout });
}

// Copies `copy` entries from the main checkout and runs `setup` in a new
// worktree at `path`. Reports through toasts; never throws.
export async function prepareWorktree(repo, path) {
  const p = await projectConfig(repo, repo.main).catch(() => null);
  if (!p) return;
  if (p.error) notify({ title: "Worktree setup skipped", body: p.error, level: "warning" });
  if (p.copy.length && path !== repo.main) {
    const r = !repo.on && isWindows()
      ? await ps("$m=$args[0]; $w=$args[1]; foreach ($f in $args[2..($args.Length-1)]) { $s = Join-Path $m $f; if (Test-Path $s) { $d = Join-Path $w $f; New-Item -ItemType Directory -Force -Path (Split-Path $d) | Out-Null; Copy-Item -Recurse -Force $s $d } }", [repo.main, path, ...p.copy])
      : await sh("/bin/sh", ["-c", 'm="$1"; w="$2"; shift 2; for f; do [ -e "$m/$f" ] || continue; mkdir -p "$(dirname "$w/$f")" && cp -R "$m/$f" "$w/$f"; done', "sh", repo.main, path, ...p.copy], { on: repo.on });
    if (!r.ok) notify({ title: "Couldn't copy files into the worktree", body: String(r.err).slice(0, 300), level: "warning" });
  }
  for (const command of p.setup) {
    notify({ title: "Setting up the worktree", body: command, level: "info", timeout: 4000 });
    const r = await shell(command, path, repo.on, 15 * 60000);
    if (!r.ok) {
      notify({ title: `Setup failed: ${command}`, body: String(r.err || r.out).split("\n").slice(-6).join("\n").slice(0, 500), level: "error" });
      return;
    }
  }
  if (p.setup.length) notify({ title: "Worktree ready", body: p.setup.join(" · "), level: "success", timeout: 3000 });
}

// Runs an action in a terminal at `folder`: a new tab, or a split. The
// terminal stays open on a shell when the command ends.
export function runAction(action, folder, on) {
  const argv = !on && isWindows()
    ? ["powershell", "-NoExit", "-Command", action.command]
    : ["/bin/sh", "-c", '"${SHELL:-/bin/sh}" -lc "$1"; s=$?; printf "\\n[%s exited %s]\\n" "$2" "$s"; exec "${SHELL:-/bin/sh}" -l', "sh", action.command, action.name];
  if (action.place === "tab") run("tab.new", { name: action.name, argv, folder });
  else run("terminal.open", { argv, folder, place: action.place });
}

// Where the developer panels point: the focused pane's repo, plus shared helpers
// for running git/gh there, reading config and resolving tokens.
import { spaces, panes, focused, exec, readTextFile, writeTextFile, appHome, run, window, shared, setShared, machines, home } from "./host.js";
import { readKeyring } from "./secrets.js";

const MOD = "mods/devkit";
const memo = globalThis[Symbol.for("devkit.memo.v1")] ??= new Map();

// The focused pane's folder and machine, like the shipped Files/Changes panels.
// A mod pane (the Work tab, a details pane) has no folder of its own: then a
// terminal in the same tab, then any in the space. A space is where its
// terminals are now; the folder it was made in is only the last resort.
export function location() {
  const space = spaces().find((s) => s.active), f = focused(), all = panes();
  const pane = f?.pane ? all.find((p) => p.pane === f.pane) : null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  const tabs = new Set((space?.tabs ?? []).map((t) => t.id));
  const sibling = pane && !pane.cwd ? all.find((p) => p.tab === pane.tab && p.cwd)?.cwd : null;
  const anyInSpace = all.find((p) => tabs.has(p.tab) && p.cwd)?.cwd;
  return { cwd: pane?.cwd || f?.cwd || sibling || anyInSpace || space?.folder || null, on, space };
}
export const locationKey = () => { const { cwd, on } = location(); return JSON.stringify([cwd, on]); };

export async function sh(command, args, { cwd, on, timeout } = {}) {
  try {
    const r = await exec(command, args, { cwd, on, ...(timeout ? { timeout } : {}) });
    return { ok: r.code === 0, out: (r.stdout ?? "").replace(/\s+$/, ""), err: (r.stderr || r.stdout || "").trim(), code: r.code };
  } catch (e) {
    return { ok: false, out: "", err: String(e?.message ?? e), code: -1 };
  }
}

// Reads that write nothing under .git, so folder watches don't loop on our own scans.
export const READ = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false"];
export const git = (root, args, on, opts = {}) => sh("git", [...READ, ...args], { cwd: root, on, ...opts });
export const gh = (root, args, on, opts = {}) => sh("gh", args, { cwd: root, on, timeout: 45000, ...opts });

// `gh api user` on this computer, then on each connected machine: [{ on, login, err }].
export function ghLogins(ttl = 300000) {
  return cached("gh:logins", ttl, async () => {
    const names = [null, ...machines().filter((m) => m.name && m.layout === "ready").map((m) => m.name)];
    return Promise.all(names.map(async (on) => {
      const r = await sh("gh", ["api", "user", "--jq", ".login"], { on, timeout: 20000 });
      return { on, login: r.ok ? r.out.trim() || null : null, err: r.ok ? null : r.code === -1 ? "gh not found" : /auth login|not logged/i.test(r.err) ? "not logged in" : r.err.split("\n")[0].slice(0, 100) };
    }));
  });
}

// Where to run gh for work not tied to a checkout (the inbox, a PR by slug):
// this computer if gh is logged in here, else the first machine where it is.
// { on, cwd } (cwd undefined on a remote machine: its home), or throws.
export async function ghHost() {
  const all = await ghLogins();
  const hit = all.find((x) => x.login && x.on === null) ?? all.find((x) => x.login);
  if (!hit) throw new Error("gh isn't logged in on this computer or any connected machine. Run `gh auth login` on one of them.");
  return { on: hit.on, cwd: hit.on ? undefined : home() };
}

export async function ghJson(root, args, on) {
  const r = await gh(root, args, on);
  if (!r.ok) throw new Error(r.err || `gh ${args[0]} failed`);
  return r.out ? JSON.parse(r.out) : null;
}

// Results that several panels ask for at once (the status bar and the PR panel
// both want the current PR) share one in-flight promise for `ttl` ms.
export function cached(key, ttl, fn) {
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.promise;
  const promise = fn().catch((e) => { memo.delete(key); throw e; });
  memo.set(key, { at: Date.now(), promise });
  return promise;
}
export const invalidate = (prefix) => { for (const k of memo.keys()) if (k.startsWith(prefix)) memo.delete(k); };

// { root, name, branch, slug, defaultBranch, main } for a folder, or null outside git.
export function repoInfo(cwd, on) {
  if (!cwd) return Promise.resolve(null);
  return cached(`repo:${on}:${cwd}`, 15000, async () => {
    const top = await git(cwd, ["rev-parse", "--show-toplevel"], on);
    if (!top.ok) return null;
    const root = top.out;
    const [branch, common, head, remote] = await Promise.all([
      git(root, ["branch", "--show-current"], on),
      git(root, ["rev-parse", "--path-format=absolute", "--git-common-dir"], on),
      git(root, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"], on),
      git(root, ["remote", "get-url", "origin"], on),
    ]);
    const main = common.ok && common.out.endsWith("/.git") ? common.out.slice(0, -5) : root;
    const m = /github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/.exec(remote.out);
    return {
      root, main, on,
      name: main.split("/").pop(),
      branch: branch.out || null,
      defaultBranch: head.ok ? head.out.replace(/^origin\//, "") : "main",
      slug: m ? m[1] : null,
    };
  });
}

// mods/devkit/config.json (tracked in dotfiles) under ~/.config/herdr-app/devkit.json
// (this machine only, never linked), merged one section deep.
export function config() {
  return cached("config", 5000, async () => {
    const read = async (path) => { try { return JSON.parse((await readTextFile(path)) ?? "{}"); } catch { return {}; } };
    const [base, local] = await Promise.all([read(`${appHome()}/${MOD}/config.json`), read(`${appHome()}/devkit.json`)]);
    const out = { ...base };
    for (const [k, v] of Object.entries(local)) {
      out[k] = v && typeof v === "object" && !Array.isArray(v) && base[k] && typeof base[k] === "object" ? { ...base[k], ...v } : v;
    }
    return out;
  });
}

// A secret from config: { keyring: "name" } (what Setup saves), { env: "NAME" }
// (read through the login shell, since Herdr's own environment is launchd's),
// { command: [...] } (its stdout), or a literal string.
export function secret(spec) {
  if (!spec) return Promise.resolve(null);
  if (typeof spec === "string") return Promise.resolve(spec);
  return cached(`secret:${JSON.stringify(spec)}`, 10 * 60000, async () => {
    if (spec.keyring) return readKeyring(spec.keyring);
    let r;
    if (spec.env && isWindows()) r = await ps("$v = [Environment]::GetEnvironmentVariable($args[0], 'User'); if (-not $v) { $v = [Environment]::GetEnvironmentVariable($args[0], 'Machine') }; [Console]::Write($v)", [spec.env]);
    else if (spec.env) r = await sh("/bin/sh", ["-c", 'exec "${SHELL:-/bin/zsh}" -lc \'printenv "$1"\' sh "$1"', "sh", spec.env]);
    else if (Array.isArray(spec.command)) r = await sh(spec.command[0], spec.command.slice(1));
    else return null;
    return r.ok ? cleanSecret(r.out) : null;
  });
}

// The first line, trimmed: tools sometimes append progress or a newline.
export const cleanSecret = (s) => (s ?? "").split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? null;

// Why a token can't be sent in an HTTP header, or null when it's fine.
export function tokenProblem(token, label = "token") {
  if (!token) return `The ${label} is empty.`;
  const bad = [...token].find((c) => c.charCodeAt(0) < 0x21 || c.charCodeAt(0) > 0x7e);
  if (bad) return `The ${label} contains an invalid character (U+${bad.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}). Copy it again from the provider, without spaces or line breaks.`;
  return null;
}

// Runs a PowerShell script with `args` available as $args. Windows PowerShell
// doesn't pass arguments after -Command as $args: it appends them to the script
// and runs them as code (a token with `>` became a redirect). So each value is
// embedded as a single-quoted literal and the whole script sent as
// -EncodedCommand (UTF-16LE base64), where nothing in a value is code.
// Progress is silenced, and any "#< CLIXML" progress XML that still gets
// into the output is stripped.
const psQuote = (v) => `'${String(v).replace(/'/g, "''")}'`;
function psEncode(script) {
  let bin = "";
  for (let i = 0; i < script.length; i++) { const c = script.charCodeAt(i); bin += String.fromCharCode(c & 0xff, c >> 8); }
  return btoa(bin);
}

export async function ps(script, args = [], opts = {}) {
  const full = `$ProgressPreference = 'SilentlyContinue'; $args = @(${args.map(psQuote).join(", ")}); ${script}`;
  const r = await sh("powershell", ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", psEncode(full)], opts);
  const strip = (t) => (t ?? "").replace(/#< CLIXML[\s\S]*$/, "").replace(/<Objs [\s\S]*<\/Objs>/g, "");
  return { ...r, out: strip(r.out).replace(/\s+$/, ""), err: strip(r.err).trim() };
}

export const LOCAL_CONFIG = () => `${appHome()}/devkit.json`;

// Merges `patch` (one section deep; null removes a key) into this machine's devkit.json.
export async function writeLocalConfig(patch) {
  const path = LOCAL_CONFIG(), before = await readTextFile(path);
  let data = {};
  try { data = JSON.parse(before ?? "{}") ?? {}; } catch { throw new Error(`${path} isn't valid JSON; fix or remove it first`); }
  for (const [k, v] of Object.entries(patch)) {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const section = { ...(data[k] ?? {}) };
      for (const [sk, sv] of Object.entries(v)) { if (sv === null) delete section[sk]; else section[sk] = sv; }
      if (Object.keys(section).length) data[k] = section; else delete data[k];
    } else if (v === null) delete data[k];
    else data[k] = v;
  }
  await writeTextFile(path, JSON.stringify(data, null, 2) + "\n", before);
  invalidate("config"); invalidate("secret:"); invalidate("linear:"); invalidate("jira:"); invalidate("slack:");
  setShared("devkit.config", Date.now());
}

// Changes whenever Setup saves, so panels can reload.
export const configVersion = () => shared("devkit.config") ?? 0;

export function openUrl(url) {
  if (!url) return;
  const platform = window()?.platform;
  if (platform === "windows") ps("Start-Process $args[0]", [url]).catch(() => {});
  else exec(platform === "macos" ? "open" : "xdg-open", [url]).catch(() => {});
}

export const isWindows = () => window()?.platform === "windows";

// A command whose output is read in a pager split: less on Unix, a PowerShell
// that stays open on Windows (it has no less).
export function pagedArgv(command) {
  return isWindows() ? ["powershell", "-NoExit", "-Command", command] : ["sh", "-c", `${command} | less -R`];
}

// Opens a program in a split beside the focused pane (falls back to a tab).
export function openTerminal(argv, folder, place = "right") {
  run("terminal.open", { argv, folder, place });
}

export function ago(at) {
  const t = typeof at === "number" ? at : Date.parse(at);
  if (!t) return "";
  const d = (Date.now() - t) / 1000;
  return d < 60 ? "now" : d < 3600 ? `${Math.round(d / 60)}m` : d < 86400 ? `${Math.round(d / 3600)}h` : d < 86400 * 45 ? `${Math.round(d / 86400)}d` : `${Math.round(d / 86400 / 30)}mo`;
}

export const icon = (name) => `${MOD}/icons/${name}.svg`;

// Ctrl/Cmd-clicked paths in terminals. Markdown opens in the document viewer
// beside the terminal. Other files open in the file view at their line when
// the terminal is on another machine (Herdr has no opener there), or always
// with "links": "all" in config; otherwise Herdr opens them as usual.
import { run } from "./lib/host.js";
import { config } from "./lib/ctx.js";
import { resolvePath, isMarkdown } from "./lib/markdown.js";

// A remote click has no resolved path: take the text, drop file:// and any
// :line[:col] or #L suffix, and resolve it against the terminal's folder.
function pathOf(link, source) {
  if (link.path) return link.path;
  const raw = String(link.raw ?? "").replace(/^file:\/\/[^/]*/, "").replace(/(:\d+(-\d+)?(:\d+)?|#L\d+.*)$/, "");
  if (!raw) return null;
  return /^([a-zA-Z]:)?[\\/]/.test(raw) ? raw : source.cwd ? resolvePath(source.cwd, raw) : null;
}

export async function handleLink({ link, source }) {
  if (link.kind !== "file") return "pass";
  const path = pathOf(link, source), on = source.machine ?? null;
  if (!path || path.startsWith("~")) return "pass";
  const at = source.pane ? { pane: source.pane } : {};
  if (isMarkdown(path)) {
    run("pane.split", { direction: "right", ...at, mod: "devkit", props: { view: "markdown", path, on } });
    return "handled";
  }
  const all = (await config().catch(() => ({}))).links === "all";
  if (!on && !all) return "pass";
  run("pane.split", { direction: "right", ...at, mod: "devkit", props: { view: "file", path, on, line: link.line ?? null } });
  return "handled";
}

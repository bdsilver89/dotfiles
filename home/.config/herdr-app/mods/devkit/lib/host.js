// Every herdr call goes through here. Importing names straight from "herdr"
// fails the whole module when the running Herdr is older and lacks one (a
// Windows build without `checking` did exactly that); a namespace import
// never fails, and a missing function only matters where it's called.
import * as H from "herdr";

const missing = (name) => () => { throw new Error(`herdr.${name} needs a newer Herdr`); };
const fn = (name, fallback = missing(name)) => (...args) => (typeof H[name] === "function" ? H[name](...args) : fallback(...args));

// Newer or optional: fall back to something harmless.
export const checking = fn("checking", () => false);
export const window = fn("window", () => null);
export const knownAgents = fn("knownAgents", async () => []);
export const watchFolder = fn("watchFolder", () => Object.assign(Promise.reject(new Error("watchFolder unavailable")), { cancel() {} }));
export const nextCommand = fn("nextCommand", () => new Promise(() => {}));
export const notify = fn("notify", () => null);
export const machines = fn("machines", () => [{ name: null, layout: "ready" }]);
export const keys = fn("keys", () => []);
export const home = fn("home", () => H.appHome?.().replace(/[\\/]\.config[\\/]herdr-app$/, "") ?? "");

// Core: present in every Herdr that runs mods.
export const theme = fn("theme");
export const settings = fn("settings");
export const props = fn("props");
export const run = fn("run");
export const spaces = fn("spaces");
export const panes = fn("panes");
export const agents = fn("agents");
export const focused = fn("focused");
export const layout = fn("layout");
export const shared = fn("shared");
export const setShared = fn("setShared");
export const openOverlay = fn("openOverlay");
export const closeOverlay = fn("closeOverlay");
export const exec = fn("exec");
export const hc = fn("hc");
export const readTextFile = fn("readTextFile");
export const writeTextFile = fn("writeTextFile");
export const appHome = fn("appHome");

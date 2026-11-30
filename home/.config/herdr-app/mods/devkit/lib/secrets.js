// Tokens live in the system keyring, never in a file: the macOS Keychain
// (service "herdr-devkit"), or libsecret's secret-tool on Linux.
import { window } from "herdr";
import { sh } from "./ctx.js";

const SERVICE = "herdr-devkit";
const mac = () => window()?.platform !== "linux" && window()?.platform !== "windows";

export async function readKeyring(name) {
  const r = mac()
    ? await sh("security", ["find-generic-password", "-s", SERVICE, "-a", name, "-w"])
    : await sh("secret-tool", ["lookup", "service", SERVICE, "account", name]);
  return r.ok && r.out ? r.out : null;
}

// The value passes through argv (security has no stdin mode for -w): it is
// visible to local `ps` for the moment the command runs.
export async function storeKeyring(name, value) {
  const r = mac()
    ? await sh("security", ["add-generic-password", "-U", "-s", SERVICE, "-a", name, "-l", `${SERVICE} ${name}`, "-w", value])
    : await sh("sh", ["-c", 'printf %s "$1" | secret-tool store --label="$2" service "$3" account "$4"', "sh", value, `${SERVICE} ${name}`, SERVICE, name]);
  if (!r.ok) throw new Error(r.err || "Couldn't save to the keyring");
}

export async function deleteKeyring(name) {
  if (mac()) await sh("security", ["delete-generic-password", "-s", SERVICE, "-a", name]);
  else await sh("secret-tool", ["clear", "service", SERVICE, "account", name]);
}

// Tokens never sit in a file as plain text: the macOS Keychain (service
// "herdr-devkit"), libsecret's secret-tool on Linux, and on Windows a DPAPI
// blob (encrypted to your Windows login by PowerShell's SecureString) under
// ~/.config/herdr-app/.devkit-secrets/.
import { window, appHome, readTextFile, writeTextFile } from "./host.js";
import { sh } from "./ctx.js";

const SERVICE = "herdr-devkit";
const platform = () => window()?.platform ?? "macos";
const blob = (name) => `${appHome()}/.devkit-secrets/${name}`;

export async function readKeyring(name) {
  let r;
  if (platform() === "windows") {
    const data = await readTextFile(blob(name)).catch(() => null);
    if (!data?.trim()) return null;
    r = await sh("powershell", ["-NoProfile", "-Command",
      "$s = ConvertTo-SecureString $args[0]; [Console]::Write([Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)))", data.trim()]);
  } else if (platform() === "linux") r = await sh("secret-tool", ["lookup", "service", SERVICE, "account", name]);
  else r = await sh("security", ["find-generic-password", "-s", SERVICE, "-a", name, "-w"]);
  return r.ok && r.out ? r.out : null;
}

// The value passes through argv for the moment the command runs (none of these
// tools reads it from stdin here), so local `ps` could see it briefly.
export async function storeKeyring(name, value) {
  let r;
  if (platform() === "windows") {
    r = await sh("powershell", ["-NoProfile", "-Command", "[Console]::Write((ConvertTo-SecureString $args[0] -AsPlainText -Force | ConvertFrom-SecureString))", value]);
    if (r.ok) await writeTextFile(blob(name), r.out, await readTextFile(blob(name)).catch(() => null));
  } else if (platform() === "linux") {
    r = await sh("sh", ["-c", 'printf %s "$1" | secret-tool store --label="$2" service "$3" account "$4"', "sh", value, `${SERVICE} ${name}`, SERVICE, name]);
  } else {
    r = await sh("security", ["add-generic-password", "-U", "-s", SERVICE, "-a", name, "-l", `${SERVICE} ${name}`, "-w", value]);
  }
  if (!r.ok) throw new Error(r.err || "Couldn't save to the keyring");
}

export async function deleteKeyring(name) {
  if (platform() === "windows") {
    const before = await readTextFile(blob(name)).catch(() => null);
    if (before !== null) await writeTextFile(blob(name), "", before);
  } else if (platform() === "linux") await sh("secret-tool", ["clear", "service", SERVICE, "account", name]);
  else await sh("security", ["delete-generic-password", "-s", SERVICE, "-a", name]);
}

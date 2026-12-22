if vim.fn.executable("jdtls") ~= 1 then
  return
end

local jdtls = require("jdtls")

local root = vim.fs.root(0, {
  "gradlew",
  "mvnw",
  "settings.gradle",
  "settings.gradle.kts",
}) or vim.fs.root(0, {
  "pom.xml",
  "build.gradle",
  "build.gradle.kts",
}) or vim.fs.root(0, ".git")

if not root then
  return
end

root = vim.uv.fs_realpath(root) or root

local workspace =
  vim.fs.joinpath(vim.fn.stdpath("cache"), "jdtls", vim.fs.basename(root) .. "-" .. vim.fn.sha256(root):sub(1, 16))

local installs =
  vim.fs.joinpath(vim.env.MISE_DATA_DIR or vim.fs.joinpath(vim.env.HOME, ".local/share/mise"), "installs")
local bundles = vim.fn.glob(vim.fs.joinpath(installs, "http-java-debug/global/java-debug.jar"), true, true)

for _, jar in
  ipairs(vim.fn.glob(vim.fs.joinpath(installs, "http-vscode-java-test/global/extension/server/*.jar"), true, true))
do
  local name = vim.fs.basename(jar)
  if name ~= "com.microsoft.java.test.runner-jar-with-dependencies.jar" and name ~= "jacocoagent.jar" then
    bundles[#bundles + 1] = jar
  end
end

jdtls.start_or_attach({
  name = "jdtls",
  cmd = {
    "jdtls",
    "-data",
    workspace,
  },
  root_dir = root,
  cmd_cwd = root,
  init_options = {
    bundles = bundles,
  },
})

if vim.fn.executable("jdtls") ~= 1 then
  return
end

local jdtls = require("jdtls")

-- Prefer project-level build markers over repository boundaries.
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

-- Persistent and unique workspace for each project/worktree.
local workspace =
  vim.fs.joinpath(vim.fn.stdpath("cache"), "jdtls", vim.fs.basename(root) .. "-" .. vim.fn.sha256(root):sub(1, 16))

jdtls.start_or_attach({
  name = "jdtls",

  cmd = {
    "jdtls",
    "-data",
    workspace,
  },

  root_dir = root,
  cmd_cwd = root,
})

-- Java-specific code operations
vim.keymap.set("n", "<leader>co", jdtls.organize_imports, {
  buffer = true,
  desc = "Organize imports",
})

-- Refactoring
vim.keymap.set("n", "<leader>cev", function()
  jdtls.extract_variable()
end, {
  buffer = true,
  desc = "Extract variable",
})

vim.keymap.set("x", "<leader>cev", "<Esc><cmd>lua require('jdtls').extract_variable(true)<cr>", {
  buffer = true,
  desc = "Extract variable",
})

vim.keymap.set("n", "<leader>cec", function()
  jdtls.extract_constant()
end, {
  buffer = true,
  desc = "Extract constant",
})

vim.keymap.set("x", "<leader>cec", "<Esc><cmd>lua require('jdtls').extract_constant(true)<cr>", {
  buffer = true,
  desc = "Extract constant",
})

vim.keymap.set("x", "<leader>cem", "<Esc><cmd>lua require('jdtls').extract_method(true)<cr>", {
  buffer = true,
  desc = "Extract method",
})

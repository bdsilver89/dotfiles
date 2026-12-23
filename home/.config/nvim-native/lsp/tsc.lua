---@type vim.lsp.Config
return {
  cmd = { "tsc", "--lsp", "--stdio" },
  filetypes = {
    "javascript",
    "javascriptreact",
    "typescript",
    "typescriptreact",
  },
  root_markers = {
    { "package-lock.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb" },
    ".git",
    { "tsconfig.json", "jsconfig.json", "package.json" },
  },
  settings = {
    ["js/ts"] = {
      inlayHints = {
        parameterNames = {
          enabled = "literals",
          suppressWhenArgumentMatchesName = true,
        },
        parameterTypes = { enabled = true },
        variableTypes = { enabled = true },
        functionLikeReturnTypes = { enabled = true },
      },
      referencesCodeLens = { enabled = true },
      implementationsCodeLens = { enabled = true },
    },
  },
}

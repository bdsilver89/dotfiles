--- JSON and JSONC language server configuration.
---@type vim.lsp.Config
return {
  cmd = { "vscode-json-language-server", "--stdio" },

  filetypes = {
    "json",
    "jsonc",
  },

  root_markers = { ".git" },

  init_options = {
    provideFormatter = true,
  },

  settings = {
    json = {
      validate = {
        enable = true,
      },
      schemas = {
        {
          fileMatch = { "package.json" },
          url = "https://www.schemastore.org/package.json",
        },
        {
          fileMatch = { "tsconfig*.json" },
          url = "https://www.schemastore.org/tsconfig.json",
        },
        {
          fileMatch = { "jsconfig.json" },
          url = "https://www.schemastore.org/jsconfig.json",
        },
      },
    },
  },
}

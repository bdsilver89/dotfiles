--- HTML language server configuration.
---@type vim.lsp.Config
return {
  cmd = { "vscode-html-language-server", "--stdio" },

  filetypes = { "html" },

  root_markers = {
    "package.json",
    ".git",
  },

  init_options = {
    configurationSection = {
      "html",
      "css",
      "javascript",
    },
    embeddedLanguages = {
      css = true,
      javascript = true,
    },
    provideFormatter = true,
  },

  settings = {
    html = {
      validate = {
        scripts = true,
        styles = true,
      },
    },
  },
}

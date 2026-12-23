--- Markdown language server configuration.
---@type vim.lsp.Config
return {
  cmd = { "marksman", "server" },

  filetypes = { "markdown" },

  root_markers = {
    ".marksman.toml",
    ".obsidian",
    ".git",
  },
}

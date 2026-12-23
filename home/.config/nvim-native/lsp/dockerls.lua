--- Dockerfile language server configuration.
---@type vim.lsp.Config
return {
  cmd = { "docker-langserver", "--stdio" },

  filetypes = { "dockerfile" },

  root_markers = {
    "Dockerfile",
    ".git",
  },
}

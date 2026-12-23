--- XML language server configuration.
---@type vim.lsp.Config
return {
  cmd = { "lemminx" },

  filetypes = {
    "xml",
    "xsd",
    "xslt",
    "svg",
  },

  root_markers = { ".git" },

  settings = {
    xml = {
      validation = {
        enabled = true,
      },
      format = {
        enabled = true,
      },
      downloadExternalResources = {
        enabled = false,
      },
    },
  },
}

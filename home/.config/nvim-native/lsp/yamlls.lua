--- YAML language server configuration with automatic schema discovery.
---@type vim.lsp.Config
return {
  cmd = { "yaml-language-server", "--stdio" },

  filetypes = {
    "yaml",
    "yaml.gitlab",
    "yaml.helm-values",
  },

  root_markers = { ".git" },

  settings = {
    redhat = {
      telemetry = {
        enabled = false,
      },
    },

    yaml = {
      validate = true,
      hover = true,
      completion = true,

      format = {
        enable = true,
      },

      schemaStore = {
        enable = true,
        url = "https://www.schemastore.org/api/json/catalog.json",
      },
    },
  },

  --- Advertise formatting before dynamic capability registration.
  ---@param client vim.lsp.Client
  on_init = function(client)
    client.server_capabilities.documentFormattingProvider = true
  end,
}

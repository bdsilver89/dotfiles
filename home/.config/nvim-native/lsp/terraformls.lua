--- HashiCorp Terraform language server configuration.
---@type vim.lsp.Config
return {
  cmd = { "terraform-ls", "serve" },

  filetypes = {
    "terraform",
    "terraform-vars",
  },

  root_markers = {
    {
      ".terraform",
      ".terraform.lock.hcl",
    },
    ".git",
  },
}

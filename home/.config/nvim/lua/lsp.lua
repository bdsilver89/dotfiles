-- Completion
vim.o.autocomplete = true
vim.o.completeopt = { "menu", "menuone", "noselect", "popup" }
vim.o.complete = "o,.,w,b,u"

-- Diagnostics
vim.diagnostic.config({
  severity_sort = true,
  underline = true,
  virtual_lines = {
    current_line = true,
    overflow = "wrap",
    source = "if_many",
  },
  float = {
    source = "if_many",
  },
  update_in_insert = false,
})

vim.keymap.set("n", "<leader>ud", function()
  vim.diagnostic.enable(not vim.diagnostic.is_enabled())
end, { desc = "Toggle diagnostics" })

vim.keymap.set("n", "<leader>xQ", function()
  vim.diagnostic.setqflist()
end, { desc = "Diagnostics to quickfix" })

vim.keymap.set("n", "<leader>xL", function()
  vim.diagnostic.setloclist()
end, { desc = "Diagnostics to location list" })

vim.keymap.set("n", "<leader>uL", function()
  local filter = { bufnr = 0 }

  vim.lsp.codelens.enable(not vim.lsp.codelens.is_enabled(filter), filter)
end, { desc = "Toggle code lens" })

vim.keymap.set("n", "<leader>cl", function()
  vim.lsp.codelens.run()
end, { desc = "Run code lens" })

vim.keymap.set("n", "<leader>uC", function()
  local filter = { bufnr = 0 }

  vim.lsp.document_color.enable(not vim.lsp.document_color.is_enabled(filter), filter, { style = "virtual" })
end, { desc = "Toggle document colors" })

-- LSP attachment
vim.api.nvim_create_autocmd("LspAttach", {
  group = vim.api.nvim_create_augroup("config_lsp", { clear = true }),
  callback = function(ev)
    local bufnr = ev.buf
    local client = vim.lsp.get_client_by_id(ev.data.client_id)
    if not client then
      return
    end

    -- Navigation
    vim.keymap.set("n", "gd", vim.lsp.buf.definition, {
      buffer = bufnr,
      desc = "Go to definition",
    })

    vim.keymap.set("n", "gD", vim.lsp.buf.declaration, {
      buffer = bufnr,
      desc = "Go to declaration",
    })

    -- Inlay hints
    if client:supports_method("textDocument/inlayHint") then
      vim.keymap.set("n", "<leader>lh", function()
        vim.lsp.inlay_hint.enable(not vim.lsp.inlay_hint.is_enabled({ bufnr = bufnr }), { bufnr = bufnr })
      end, {
        buffer = bufnr,
        desc = "Toggle inlay hints",
      })
    end

    -- Document colors
    if client:supports_method("textDocument/documentColor") then
      vim.lsp.document_color.enable(true, { bufnr = bufnr }, {
        style = "virtual",
      })
    end
  end,
})

-- Language servers
vim.lsp.enable({
  -- Systems
  "clangd",
  "rust_analyzer",
  "gopls",
  "neocmake",

  -- Python
  "ty",
  "ruff",

  -- Shell
  "bashls",

  -- Web
  "tsc",
  "eslint",
  "html",
  "cssls",
  "tailwindcss",
  "emmet_language_server",

  -- Configuration
  "lua_ls",
  "jsonls",
  "yamlls",
  "taplo",
  "dockerls",
  "docker_compose_language_service",

  -- Documentation
  "marksman",
})

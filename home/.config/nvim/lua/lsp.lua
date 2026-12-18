-- Completion
vim.o.autocomplete = true
vim.o.completeopt = { "menu", "menuone", "noselect", "fuzzy", "popup" }
vim.o.complete = "o,."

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

local references = vim.api.nvim_create_augroup("config_lsp_references", { clear = true })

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

    -- Completion
    if client:supports_method("textDocument/completion") then
      vim.lsp.completion.enable(true, client.id, bufnr, { autotrigger = true })
    end
    if client:supports_method("textDocument/inlineCompletion") then
      vim.lsp.inline_completion.enable(true, { client_id = client.id, bufnr = bufnr })
    end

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

    -- References
    if client:supports_method("textDocument/documentHighlight", bufnr) then
      vim.api.nvim_clear_autocmds({
        group = references,
        buffer = bufnr,
      })

      vim.api.nvim_create_autocmd("CursorHold", {
        group = references,
        buffer = bufnr,
        callback = vim.lsp.buf.document_highlight,
      })

      vim.api.nvim_create_autocmd({
        "CursorMoved",
        "CursorMovedI",
        "InsertEnter",
        "BufLeave",
      }, {
        group = references,
        buffer = bufnr,
        callback = vim.lsp.buf.clear_references,
      })
    end

    -- Call hierarchy
    if client:supports_method("textDocument/prepareCallHierarchy", bufnr) then
      vim.keymap.set("n", "<leader>ci", vim.lsp.buf.incoming_calls, {
        buffer = bufnr,
        desc = "Incoming calls",
      })

      vim.keymap.set("n", "<leader>cI", vim.lsp.buf.outgoing_calls, {
        buffer = bufnr,
        desc = "Outgoing calls",
      })
    end

    -- Type hierarchy
    if client:supports_method("textDocument/prepareTypeHierarchy", bufnr) then
      vim.keymap.set("n", "<leader>ct", function()
        vim.lsp.buf.typehierarchy("subtypes")
      end, {
        buffer = bufnr,
        desc = "Subtypes",
      })

      vim.keymap.set("n", "<leader>cT", function()
        vim.lsp.buf.typehierarchy("supertypes")
      end, {
        buffer = bufnr,
        desc = "Supertypes",
      })
    end
  end,
})

vim.api.nvim_create_autocmd("LspDetach", {
  group = references,
  callback = function(event)
    local clients = vim.lsp.get_clients({
      bufnr = event.buf,
      method = "textDocument/documentHighlight",
    })

    for _, client in ipairs(clients) do
      if client.id ~= event.data.client_id then
        return
      end
    end

    vim.lsp.buf.clear_references()

    vim.api.nvim_clear_autocmds({
      group = references,
      buffer = event.buf,
    })
  end,
})

-- Progress
vim.api.nvim_create_autocmd("LspProgress", {
  group = vim.api.nvim_create_augroup("config_lsp_progress", { clear = true }),
  callback = function(ev)
    local value = ev.data.params.value
    if type(value) ~= "table" then
      return
    end

    local done = value.kind == "end"
    vim.api.nvim_echo({ { value.message or (done and "done" or "") } }, false, {
      id = "lsp." .. ev.data.client_id .. "." .. ev.data.params.token,
      kind = "progress",
      source = "vim.lsp",
      title = value.title,
      status = done and "success" or "running",
      percent = value.percentage,
    })
  end,
})

-- Language servers
vim.lsp.enable({
  -- Snippets
  "snippets",

  -- Systems
  "clangd",
  "rust_analyzer",
  "gopls",
  "neocmake",

  -- Python
  "basedpyright",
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
  "lemminx",
  "terraformls",

  -- Documentation
  "marksman",
})

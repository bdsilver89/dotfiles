vim.diagnostic.config({
  underline = true,
  virtual_text = false,
  update_in_insert = false,
  severity_sort = true,
  signs = {
    text = {
      [vim.diagnostic.severity.ERROR] = "",
      [vim.diagnostic.severity.WARN] = "",
      [vim.diagnostic.severity.HINT] = "",
      [vim.diagnostic.severity.INFO] = "",
    },
  },
  jump = {
    on_jump = function(_, bufnr)
      vim.diagnostic.open_float({ bufnr = bufnr, scope = "cursor", focus = false })
    end,
  },
})

vim.keymap.set("n", "grf", vim.diagnostic.open_float, { desc = "Diagnostic float" })

vim.lsp.enable({
  "snippets",

  -- systems
  "clangd",
  "rust_analyzer",
  "gopls",
  "neocmake",

  -- python
  "basedpyright",
  "ruff",

  -- shell
  "bashls",

  -- web
  "tsc",
  "eslint",
  "html",
  "cssls",
  "tailwindcss",
  "emmet_language_server",

  --configuration
  "lua_ls",
  "jsonls",
  "yamlls",
  "taplo",
  "dockerls",
  "docker_compose_language_service",
  "lemminx",
  "terraformls",

  -- docs
  "marksman",
})

local group = vim.api.nvim_create_augroup("config_lsp", { clear = true })

vim.api.nvim_create_autocmd("LspAttach", {
  group = group,
  callback = function(ev)
    local client = vim.lsp.get_client_by_id(ev.data.client_id)
    if not client then
      return
    end

    if client:supports_method("textDocument/completion") then
      vim.lsp.completion.enable(true, client.id, ev.buf, { autotrigger = true })
    end
  end,
})

vim.api.nvim_create_autocmd("LspProgress", {
  group = group,
  callback = function(ev)
    local value = ev.data.params.value
    local client = vim.lsp.get_client_by_id(ev.data.client_id)
    local client_name = client and client.name or "LSP"

    vim.api.nvim_echo({ { value.message or "Done" } }, false, {
      id = "lsp." .. tostring(ev.data.params.token),
      kind = "progress",
      source = "vim.lsp",
      title = string.format("[%s] %s", client_name, value.title or ""),
      status = value.kind ~= "end" and "running" or "success",
      percent = value.percentage,
    })
  end,
})

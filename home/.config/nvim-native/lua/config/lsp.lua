---@type string[]
local servers = {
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

  -- Configuration and infrastructure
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
}

---Configure buffer-local LSP features.
---@param client vim.lsp.Client
---@param bufnr integer
local function on_attach(client, bufnr)
  local map = vim.keymap.set

  if client:supports_method("textDocument/definition", bufnr) then
    vim.keymap.set("n", "gd", vim.lsp.buf.definition, { desc = "Goto definition", buffer = bufnr })
  end

  if client:supports_method("textDocument/declaration", bufnr) then
    vim.keymap.set("n", "gD", vim.lsp.buf.declaration, { desc = "Goto declaration", buffer = bufnr })
  end

  if client:supports_method("workspace/symbol", bufnr) then
    vim.keymap.set("n", "gW", vim.lsp.buf.workspace_symbol, { desc = "Workspace symbols", buffer = bufnr })
  end

  if client:supports_method("textDocument/codeLens", bufnr) then
    vim.lsp.codelens.enable(true, { bufnr = bufnr, client_id = client.id })
  end

  if client:supports_method("textDocument/inlayHint", bufnr) then
    vim.keymap.set("n", "<leader>uh", function()
      local filter = { bufnr = bufnr }

      vim.lsp.inlay_hint.enable(not vim.lsp.inlay_hint.is_enabled(filter), filter)
    end, { desc = "Toggle inlay hints", buffer = bufnr })
  end

  if client:supports_method("textDocument/formatting", bufnr) then
    vim.keymap.set("n", "grf", function()
      vim.lsp.buf.format({ bufnr = bufnr })
    end, { desc = "Format buffer", buffer = bufnr })
  end
end

vim.api.nvim_create_autocmd("LspAttach", {
  group = vim.api.nvim_create_augroup("config_lsp", { clear = true }),
  desc = "Configure attached language server",
  callback = function(event)
    local client = vim.lsp.get_client_by_id(event.data.client_id)

    if client then
      on_attach(client, event.buf)
    end
  end,
})

vim.api.nvim_create_autocmd("LspProgress", {
  group = vim.api.nvim_create_augroup("config_lsp_progress", { clear = true }),
  desc = "Language server progress messages",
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

-- Enable servers as their configuration files become available.
for _, server in ipairs(servers) do
  local files = vim.api.nvim_get_runtime_file(
    "lsp/" .. server .. ".lua",
    false
  )

  if #files > 0 then
    vim.lsp.enable(server)
  end
end

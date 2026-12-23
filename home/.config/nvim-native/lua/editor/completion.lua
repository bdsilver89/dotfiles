local M = {}

---Enable native LSP completion for attached client.
---@param client vim.lsp.Client
---@param bufnr integer
function M.enable(client, bufnr)
  if not client:supports_method("textDocument/completion", bufnr) then
    return
  end

  vim.bo[bufnr].omnifunc = vim.lsp.omnifunc

  local sources = vim.split(vim.bo[bufnr].complete, ",", {
    plain = true,
    trimempty = true,
  })

  if not vim.tbl_contains(sources, "o") then
    table.insert(sources, 1, "o")
    vim.bo[bufnr].complete = table.concat(sources, ",")
  end

  vim.lsp.completion.enable(true, client.id, bufnr, { autotrigger = false })

  vim.keymap.set("i", "<C_Space>", function()
    vim.lsp.completion.get()
  end, { desc = "Trigger LSP completion", buffer = bufnr })
end

vim.api.nvim_create_autocmd("LspAttach", {
  group = vim.api.nvim_create_augroup("config_completion", { clear = true }),
  desc = "Enable LSP completion",
  callback = function(ev)
    local client = vim.lsp.get_client_by_id(ev.data.client_id)
    if client then
      M.enable(client, ev.buf)
    end
  end,
})

return M

---@alias SnippetsDefinition table<string, string>

local M = {}

---Load snippet definitions for a filetype.
---@param name string
---@return SnippetsDefinition
local function load_snippets(name)
  local files = vim.api.nvim_get_runtime_file("lua/snippets/" .. name .. ".lua", false)
  if #files == 0 then
    return {}
  end

  return require("snippets." .. name)
end

---Get global and filetype-specific snippets.
---@param filetype? string
---@return SnippetsDefinition
function M.get(filetype)
  return vim.tbl_extend("force",
    load_snippets("global"),
    load_snippets(filetype or vim.bo.filetype))
end

---Expand the snippet trigger immediately before the cursor.
---@return boolean expanded
function M.expand()
  local cursor = vim.api.nvim_win_get_cursor(0)
  local row = cursor[1] - 1
  local col = cursor[2]

  local line = vim.api.nvim_get_current_line()
  local trigger = vim.fn.matchstr(
    line:sub(1, col),
    [[\k\+$]]
  )

  if trigger == "" then
    return false
  end

  local snippet = M.get()[trigger]
  if not snippet then
    return false
  end

  local start_col = col - #trigger

  vim.api.nvim_buf_set_text(0, row, start_col, row, col, {})

  vim.api.nvim_win_set_cursor(0, { row + 1, start_col })

  vim.snippet.expand(snippet)
  return true
end

---List available snippet triggers.
function M.list()
  local triggers = vim.tbl_keys(M.get())
  table.sort(triggers)

  if #triggers == 0 then
    vim.notify("No snippets available")
    return
  end

  vim.notify(table.concat(triggers, "\n"))
end

vim.keymap.set("i", "<C-j>", function()
  local cancel = vim.fn.pumvisible() == 1 and "<C-e>" or ""

  return cancel
    .. "<Cmd>lua require('editor.snippets').expand()<CR>"
end, { desc = "Expand snippet", expr = true })

vim.api.nvim_create_user_command("Snippets", M.list, { desc = "List available snippets" })

return M

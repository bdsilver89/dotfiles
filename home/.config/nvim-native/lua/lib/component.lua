local M = {}

---@class PanelComponent
---@field bufnr integer
---@field on_show? fun(winid: integer)
local Component = {}
Component.__index = Component

---Create a scratch component that survives switching to another view.
---@return PanelComponent
function M.new()
  local bufnr = vim.api.nvim_create_buf(false, true)
  vim.bo[bufnr].bufhidden = "hide"
  vim.bo[bufnr].modifiable = false
  return setmetatable({ bufnr = bufnr }, Component)
end

---Replace the displayed rows.
---@param lines string[]
function Component:render(lines)
  vim.bo[self.bufnr].modifiable = true
  vim.api.nvim_buf_set_lines(self.bufnr, 0, -1, false, lines)
  vim.bo[self.bufnr].modifiable = false
end

---Install a normal-mode mapping for this view.
---@param key string
---@param action fun()
---@param desc string
function Component:map(key, action, desc)
  vim.keymap.set("n", key, action, { buffer = self.bufnr, desc = desc })
end

---Dispose of the scratch buffer and its buffer-local handlers.
function Component:dispose()
  if vim.api.nvim_buf_is_valid(self.bufnr) then
    vim.api.nvim_buf_delete(self.bufnr, { force = true })
  end
end

return M

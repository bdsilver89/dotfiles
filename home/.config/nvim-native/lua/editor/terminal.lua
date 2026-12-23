local M = {}

---@type table<string, integer>
local terminals = {}

---Select an existing named terminal.
---@param prompt? string
---@param on_select? fun(name: string)
function M.select(prompt, on_select)
  ---@type string[]
  local names = {}

  for name, bufnr in pairs(terminals) do
    if vim.api.nvim_buf_is_valid(bufnr) then
      names[#names + 1] = name
    end
  end

  if #names == 0 then
    vim.notify("No named terminals", vim.log.levels.INFO)
    return
  end

  table.sort(names)
  vim.ui.select(names, { prompt = prompt or "Switch terminal" }, function(name)
    local bufnr = name and terminals[name]
    if name and bufnr and vim.api.nvim_buf_is_valid(bufnr) then
      local action = on_select or M.open
      action(name)
    end
  end)
end

---Open or create a named terminal
---@param name string
function M.open(name)
  name = vim.trim(name)
  if name == "" then
    return
  end

  local bufnr = terminals[name]
  if bufnr and vim.api.nvim_buf_is_valid(bufnr) then
    local winid = vim.fn.bufwinid(bufnr)
    if winid ~= -1 then
      vim.api.nvim_set_current_win(winid)
    else
      vim.cmd("botright sbuffer " .. bufnr)
    end
    return
  end

  vim.cmd("botright new")
  vim.cmd.terminal()

  bufnr = vim.api.nvim_get_current_buf()
  vim.bo[bufnr].bufhidden = "hide"
  terminals[name] = bufnr
end

---Stop a named shell and keep its terminal buffer.
---@param name string
function M.stop(name)
  local bufnr = terminals[vim.trim(name)]
  if not bufnr or not vim.api.nvim_buf_is_valid(bufnr) then
    vim.notify("Terminal not found: " .. name, vim.log.levels.WARN)
    return
  end

  local job = vim.bo[bufnr].channel
  if job == 0 or vim.fn.jobstop(job) == 0 then
    vim.notify("Terminal is already stopped: " .. name, vim.log.levels.INFO)
  end
end

return M

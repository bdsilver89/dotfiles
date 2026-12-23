local M = {}
local component = require("lib.component")

---Create the listed-buffers view.
---@param target fun(): integer?
---@return PanelComponent
function M.create(target)
  local view = component.new()

  ---@type integer[]
  local rows = {}

  ---Refresh the displayed buffer names and modified markers.
  local function refresh()
    local lines = {}
    rows = {}

    for _, info in ipairs(vim.fn.getbufinfo({ buflisted = 1 })) do
      local name = info.name == "" and "[No Name]"
        or vim.fn.fnamemodify(info.name, ":~:.")
      local modified = info.changed == 1 and " [+]" or ""

      rows[#rows + 1] = info.bufnr
      lines[#lines + 1] = ("%d  %s%s"):format(info.bufnr, name, modified)
    end

    view:render(lines)
  end

  view:map("<CR>", function()
    local bufnr = rows[vim.api.nvim_win_get_cursor(0)[1]]
    if not bufnr or not vim.api.nvim_buf_is_valid(bufnr) then
      refresh()
      return
    end

    local source = target()
    if not source then
      vim.notify("Reopen Buffers from an editing window", vim.log.levels.INFO)
      return
    end

    vim.api.nvim_set_current_win(source)
    vim.cmd.buffer({ count = bufnr })
  end, "Open selected buffer")

  view:map("r", refresh, "Refresh buffers")

  vim.api.nvim_create_autocmd("BufEnter", {
    buffer = view.bufnr,
    callback = refresh,
    desc = "Refresh Buffers on entry",
  })

  refresh()
  return view
end

return M

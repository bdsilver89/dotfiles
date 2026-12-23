local M = {}
local component = require("lib.component")

---Create a view of Neovim's uppercase file marks.
---@param target fun(): integer?
---@return PanelComponent
function M.create(target)
  local view = component.new()

  ---@type string[]
  local rows = {}

  local function refresh()
    local lines = {}
    rows = {}

    for _, mark in ipairs(vim.fn.getmarklist()) do
      local name = mark.mark:match("^'([A-Z])$")
      if name and mark.pos[2] > 0 then
        local file = mark.file and mark.file ~= "" and vim.fn.strtrans(mark.file) or "[No Name]"
        rows[#rows + 1] = name
        lines[#lines + 1] = ("%s  %s:%d"):format(name, file, mark.pos[2])
      end
    end

    view:render(#lines > 0 and lines or { "Set a bookmark with mA through mZ." })
  end

  view:map("<CR>", function()
    local mark = rows[vim.api.nvim_win_get_cursor(0)[1]]
    local source = target()
    if mark and source then
      vim.api.nvim_set_current_win(source)
      vim.cmd.normal({ bang = true, args = { "`" .. mark } })
    end
  end, "Jump to bookmark")
  view:map("r", refresh, "Refresh bookmarks")

  vim.api.nvim_create_autocmd("BufEnter", {
    buffer = view.bufnr,
    callback = refresh,
    desc = "Refresh bookmarks on entry",
  })

  refresh()
  return view
end

return M

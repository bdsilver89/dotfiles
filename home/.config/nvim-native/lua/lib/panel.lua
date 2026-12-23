local M = {}

---@class PanelView
---@field id string
---@field title string
---@field create fun(target: fun(): integer?, winid: integer): PanelComponent

---@class PanelState
---@field winid integer
---@field source integer
---@field active integer
---@field components table<integer, PanelComponent>
---@field cursors table<integer, integer[]>

---@class Panel
---@field toggle fun(id: string)

---Create a panel with one window per tab and independently cached views.
---@param side "left"|"right"
---@param width integer
---@param views PanelView[]
---@return Panel
function M.new(side, width, views)
  ---@type table<integer, PanelState>
  local tabs = {}
  local positions = {}
  for index, view in ipairs(views) do
    positions[view.id] = index
  end

  ---@param state PanelState
  ---@param index integer
  local function show(state, index)
    local winid = state.winid
    if state.active > 0 then
      state.cursors[state.active] = vim.api.nvim_win_get_cursor(winid)
    end

    local view = views[index]
    local component = state.components[index]
    if not component then
      component = view.create(function()
        if vim.api.nvim_win_is_valid(state.source) then
          return state.source
        end
      end, winid)
      state.components[index] = component

      component:map("q", function()
        vim.api.nvim_win_close(winid, false)
      end, "Close panel")
      if #views > 1 then
        component:map("[", function()
          show(state, (state.active - 2) % #views + 1)
        end, "Previous panel view")
        component:map("]", function()
          show(state, state.active % #views + 1)
        end, "Next panel view")
      end
    end

    state.active = index
    vim.api.nvim_set_current_win(winid)
    vim.api.nvim_win_set_buf(winid, component.bufnr)
    local cursor = state.cursors[index]
    if cursor then
      vim.api.nvim_win_set_cursor(winid, {
        math.min(cursor[1], vim.api.nvim_buf_line_count(component.bufnr)),
        cursor[2],
      })
    end

    local labels = vim.tbl_map(function(candidate)
      local group = candidate == view and "TabLineSel" or "TabLine"
      return "%#" .. group .. "# " .. candidate.title:gsub("%%", "%%%%") .. " "
    end, views)
    vim.wo[winid].winbar = #views == 1 and view.title:gsub("%%", "%%%%")
      or table.concat(labels) .. "%*"
    vim.wo[winid].winfixwidth = true
    vim.wo[winid].number = false
    vim.wo[winid].relativenumber = false
    vim.wo[winid].wrap = false
    if component.on_show then
      component.on_show(winid)
    end
  end

  return {
    toggle = function(id)
      local index = assert(positions[id], "Unknown panel view: " .. id)
      local tabpage = vim.api.nvim_get_current_tabpage()
      local source = vim.api.nvim_get_current_win()
      if vim.bo.buftype ~= "" then
        for _, winid in ipairs(vim.api.nvim_tabpage_list_wins(tabpage)) do
          if vim.bo[vim.api.nvim_win_get_buf(winid)].buftype == "" then
            source = winid
            break
          end
        end
      end
      local state = tabs[tabpage]
      if state then
        if state.active == index then
          vim.api.nvim_win_close(state.winid, false)
          return
        end
        if source ~= state.winid and vim.bo[vim.api.nvim_win_get_buf(source)].buftype == "" then
          state.source = source
        end
      else
        local position = side == "left" and "topleft" or "botright"
        vim.cmd(("%s %dvsplit"):format(position, width))
        local winid = vim.api.nvim_get_current_win()
        state = { winid = winid, source = source, active = 0, components = {}, cursors = {} }
        tabs[tabpage] = state
        local components = state.components
        vim.api.nvim_create_autocmd("WinClosed", {
          pattern = tostring(winid),
          once = true,
          callback = function()
            tabs[tabpage] = nil
            vim.schedule(function()
              for _, component in pairs(components) do
                component:dispose()
              end
            end)
          end,
        })
      end
      show(state, index)
    end,
  }
end

return M

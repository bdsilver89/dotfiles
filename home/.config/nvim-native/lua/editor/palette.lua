local M = {}

---Open a file from Neovim's recent-file history.
local function open_recent_file()
  ---@type string[]
  local files = vim.v.oldfiles

  if #files == 0 then
    vim.notify("No recent files", vim.log.levels.INFO)
    return
  end

  vim.ui.select(files, { prompt = "Recent files" }, function(path)
    if path then
      vim.cmd.edit({
        args = { path },
        magic = { file = false, bar = false },
      })
    end
  end)
end

---Switch to a listed buffer.
local function switch_buffer()
  local current = vim.api.nvim_get_current_buf()
  local buffers = vim.tbl_filter(function(buffer)
    return buffer.bufnr ~= current
  end, vim.fn.getbufinfo({ buflisted = 1 }))

  if #buffers == 0 then
    vim.notify("No other listed buffers", vim.log.levels.INFO)
    return
  end

  vim.ui.select(buffers, {
    prompt = "Switch buffer",
    format_item = function(buffer)
      local name = buffer.name == "" and "[No Name]"
        or vim.fn.fnamemodify(buffer.name, ":~:.")
      local modified = buffer.changed == 1 and " [+]" or ""
      return ("%d  %s%s"):format(buffer.bufnr, name, modified)
    end,
  }, function(buffer)
    if buffer and vim.api.nvim_buf_is_valid(buffer.bufnr) then
      vim.cmd.buffer({ count = buffer.bufnr })
    end
  end)
end

---Set the workspace directory for the invoking window.
local function switch_workspace()
  local winid = vim.api.nvim_get_current_win()

  vim.ui.input({
    prompt = "Workspace directory",
    default = vim.fn.getcwd(),
    completion = "dir",
  }, function(path)
    if not path or path == "" or not vim.api.nvim_win_is_valid(winid) then
      return
    end

    vim.api.nvim_win_call(winid, function()
      local directory = vim.fn.fnamemodify(path, ":p")
      if vim.fn.isdirectory(directory) == 0 then
        vim.notify("Directory not found: " .. path, vim.log.levels.WARN)
        return
      end

      vim.cmd.lcd({
        args = { directory },
        magic = { file = false, bar = false },
      })
    end)
  end)
end


---@class PaletteAction
---@field label string
---@field run fun()

---Jump to an uppercase file mark.
local function jump_to_bookmark()
  local marks = vim.tbl_filter(function(mark)
    return mark.mark:match("^'[A-Z]$") ~= nil and mark.pos[2] > 0
  end, vim.fn.getmarklist())

  if #marks == 0 then
    vim.notify("No bookmarks. Set one with mA through mZ.", vim.log.levels.INFO)
    return
  end

  vim.ui.select(marks, {
    prompt = "Jump to bookmark",
    format_item = function(mark)
      return ("%s  %s:%d"):format(mark.mark:sub(2), mark.file, mark.pos[2])
    end,
  }, function(mark)
    if mark then
      vim.cmd.normal({ bang = true, args = { "`" .. mark.mark:sub(2) } })
    end
  end)
end

---@type PaletteAction[]
local actions  = {
  {
    label = "Find files",
    run = function()
      require("editor.find").open()
    end,
  },
  {
    label = "Search project text",
    run = function()
      vim.ui.input({ prompt = "Search pattern " }, function(pattern)
        if pattern and pattern ~= "" then
          require("editor.grep").search(pattern)
        end
      end)
    end,
  },
  {
    label = "Open recent file",
    run = open_recent_file,
  },
  {
    label = "Jump to bookmark",
    run = jump_to_bookmark,
  },
  {
    label = "Switch buffer",
    run = switch_buffer,
  },
  {
    label = "Browse directory",
    run = function()
      vim.cmd.edit(".")
    end,
  },
  {
    label = "Toggle Files sidebar",
    run = function()
      require("editor.explorer").toggle()
    end,
  },
  {
    label = "Switch workspace directory",
    run = switch_workspace,
  },
  {
    label = "Save workspace session",
    run = function()
      vim.ui.input({ prompt = "Session name" }, function(name)
        if name then
          require("editor.session").save(name)
        end
      end)
    end,
  },
  {
    label = "Restore workspace session",
    run = function()
      require("editor.session").select()
    end,
  },
  {
    label = "Select compiler profile",
    run = function()
      local bufnr = vim.api.nvim_get_current_buf()
      local profiles = vim.fn.getcompletion("", "compiler")

      vim.ui.select(profiles, { prompt = "Compiler profile" }, function(profile)
        if profile and vim.api.nvim_buf_is_valid(bufnr) then
          vim.api.nvim_buf_call(bufnr, function()
            vim.cmd.compiler(profile)
          end)
        end
      end)
    end,
  },
  {
    label = "Run build",
    run = function()
      local winid = vim.api.nvim_get_current_win()
      local bufnr = vim.api.nvim_get_current_buf()

      vim.ui.input({ prompt = "Build arguments (optional)" }, function(args)
        if args == nil
          or not vim.api.nvim_win_is_valid(winid)
          or vim.api.nvim_win_get_buf(winid) ~= bufnr
        then
          return
        end

        vim.api.nvim_win_call(winid, function()
          require("editor.make").run(args)
        end)
      end)
    end,
  },
  {
    label = "Repeat last build",
    run = function()
      vim.cmd.MakeLast()
    end,
  },
  {
    label = "Show build log",
    run = function()
      vim.cmd.MakeLog()
    end,
  },
  {
    label = "Stop build",
    run = function()
      vim.cmd.MakeStop()
    end,
  },
  {
    label = "Open named terminal",
    run = function()
      vim.ui.input({ prompt = "Terminal name " }, function(name)
        if name then
          require("editor.terminal").open(name)
        end
      end)
    end,
  },
  {
    label = "Switch terminal",
    run = function()
      require("editor.terminal").select()
    end,
  },
  {
    label = "Stop terminal",
    run = function()
      local terminal = require("editor.terminal")
      terminal.select("Stop terminal", terminal.stop)
    end,
  },
  {
    label = "Toggle Structure sidebar",
    run = function()
      require("editor.outline").toggle()
    end,
  },
  {
    label = "Search workspace symbols",
    run = function()
      vim.lsp.buf.workspace_symbol(nil, { loclist = true })
    end,
  },
  {
    label = "Peek definition",
    run = function()
      local winid = vim.api.nvim_get_current_win()
      local bufnr = vim.api.nvim_get_current_buf()
      local cursor = vim.api.nvim_win_get_cursor(winid)

      vim.lsp.buf.definition({
        on_list = function(result)
          if vim.api.nvim_get_current_win() ~= winid
            or vim.api.nvim_get_current_buf() ~= bufnr
            or not vim.deep_equal(vim.api.nvim_win_get_cursor(winid), cursor)
          then
            return
          end

          local item = result.items and result.items[1]
          if item and item.user_data then
            vim.lsp.util.preview_location(item.user_data, {
              focusable = false,
              max_height = 15,
            })
          end
        end,
      })
    end,
  },
  {
    label = "Toggle Calls sidebar",
    run = function()
      require("editor.panels").toggle_calls()
    end,
  },
  {
    label = "Show incoming calls",
    run = function()
      vim.lsp.buf.incoming_calls()
    end,
  },
  {
    label = "Show outgoing calls",
    run = function()
      vim.lsp.buf.outgoing_calls()
    end,
  },
  {
    label = "Show supertypes",
    run = function()
      vim.lsp.buf.typehierarchy("supertypes")
    end,
  },
  {
    label = "Show subtypes",
    run = function()
      vim.lsp.buf.typehierarchy("subtypes")
    end,
  },
  {
    label = "Show Git status",
    run = function ()
      require("editor.git").status()
    end,
  },
  {
    label = "Show Git hunks",
    run = function()
      require("editor.git").file_hunks()
    end,
  },
  {
    label = "Show file history",
    run = function()
      require("editor.git").file_history()
    end,
  },
  {
    label = "Blame current line",
    run = function()
      require("editor.git").blame_line()
    end,
  },
  {
    label = "Show workspace diagnostics",
    run = function()
      vim.diagnostic.setqflist()
    end,
  },
}

---Find palette actions by label.
---@param query string
---@return PaletteAction[]
local function match_actions(query)
  query = vim.trim(query)
  if query == "" then
    return actions
  end

  return vim.fn.matchfuzzy(actions, query, { key = "label" })
end

vim.api.nvim_create_user_command("Palette", function(opts)
  local query = vim.trim(opts.args)

  for _, action in ipairs(actions) do
    if action.label == query then
      action.run()
      return
    end
  end

  local matches = match_actions(query)
  if #matches == 1 then
    matches[1].run()
  elseif #matches == 0 then
    vim.notify("No matching action", vim.log.levels.INFO)
  else
    vim.notify("Multiple matches. Use Tab to select an action", vim.log.levels.INFO)
  end
end, {
  desc = "Search actions",
  nargs = "+",
  complete = function(_, line, cursor)
    local query = line:sub(1, cursor):match("^%s*Palette%s+(.*)$") or ""
    return vim.tbl_map(function(action)
      return action.label
    end, match_actions(query))
  end,
})


---Open the command palette.
function M.open()
  vim.api.nvim_feedkeys(":Palette ", "n", false)
end

return M

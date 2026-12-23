local M = {}
local process = require("lib.process")

---Open a read-only patch for a commit in the history list.
---@param commit string
---@param cwd string
local function show_commit(commit, cwd)
  local winid = vim.api.nvim_get_current_win()
  local history = vim.api.nvim_get_current_buf()

  process.run({
    name = "git:show-commit",
    cwd = cwd,
    cmd = {
      "git",
      "--no-pager",
      "show",
      "--no-ext-diff",
      "--no-textconv",
      "--no-color",
      "--stat",
      "--patch",
      commit,
      "--",
    },
    on_exit = function(result)
      if result.code ~= 0 then
        vim.notify(vim.trim(result.stderr or "Git show failed"), vim.log.levels.WARN)
        return
      end

      if
        not vim.api.nvim_win_is_valid(winid)
        or vim.api.nvim_win_get_buf(winid) ~= history
      then
        return
      end

      vim.api.nvim_win_call(winid, function()
        local preview = vim.api.nvim_create_buf(false, true)
        vim.bo[preview].bufhidden = "wipe"
        vim.api.nvim_buf_set_lines(preview, 0, -1, false, vim.split(result.stdout or "", "\n", { plain = true }))
        vim.bo[preview].filetype = "git"
        vim.bo[preview].modifiable = false
        vim.keymap.set("n", "q", "<cmd>close<cr>", {
          buffer = preview,
          desc = "Close Git commit preview",
        })

        vim.cmd("botright sbuffer " .. preview)
      end)
    end,
  })
end

---Show Git history for the current file.
function M.file_history()
  local bufnr = vim.api.nvim_get_current_buf()
  local path = vim.api.nvim_buf_get_name(bufnr)
  if path == "" or vim.bo[bufnr].buftype ~= "" then
    vim.notify("Open a file to view its Git history", vim.log.levels.INFO)
    return
  end

  if vim.fn.executable("git") == 0 then
    vim.notify("Git is unavailable", vim.log.levels.WARN)
    return
  end

  local winid = vim.api.nvim_get_current_win()
  process.run({
    name = "git:file-history",
    cwd = vim.fs.dirname(path),
    cmd = {
      "git",
      "--no-pager",
      "--literal-pathspecs",
      "log",
      "--follow",
      "--format=%h %as %s",
      "--",
      path
    },
    on_exit = function(result)
      if result.code ~= 0 then
        vim.notify(vim.trim(result.stderr or "Git history failed"), vim.log.levels.WARN)
        return
      end

      local lines = vim.split(result.stdout or "", "\n", {
        plain = true,
        trimempty = true,
      })
      if #lines == 0 then
        vim.notify("No Git history for this file", vim.log.levels.INFO)
        return
      end

      if not vim.api.nvim_win_is_valid(winid) then
        return
      end

      vim.api.nvim_win_call(winid, function()
        vim.cmd("botright new")
        local history = vim.api.nvim_get_current_buf()
        vim.bo[history].buftype = "nofile"
        vim.bo[history].bufhidden = "wipe"
        vim.bo[history].swapfile = false
        vim.api.nvim_buf_set_lines(history, 0, -1, false, lines)
        vim.bo[history].modifiable = false

        vim.keymap.set("n", "<CR>", function()
          local commit = vim.api.nvim_get_current_line():match("^(%x+) ")
          if commit then
            show_commit(commit, vim.fs.dirname(path))
          end
        end, { desc = "Inspect Git commit", buffer = history })

        vim.keymap.set("n", "q", "<cmd>close<cr>", {
          desc = "Close Git history",
          buffer = history,
        })
      end)
    end,
  })
end


---Show Git blame for the current line, including unsaved edits.
function M.blame_line()
  local bufnr = vim.api.nvim_get_current_buf()
  local path = vim.api.nvim_buf_get_name(bufnr)
  if path == "" or vim.bo[bufnr].buftype ~= "" then
    vim.notify("Open a file to view Git blame", vim.log.levels.INFO)
    return
  end

  if vim.fn.executable("git") == 0 then
    vim.notify("Git is unavailable", vim.log.levels.WARN)
    return
  end

  local line = vim.api.nvim_win_get_cursor(0)[1]
  local cmd = {
    "git", "--no-pager", "--literal-pathspecs", "blame",
    "--date=short", "-L", ("%d,%d"):format(line, line),
  }

  ---@type string?
  local stdin
  if vim.bo[bufnr].modified then
    vim.list_extend(cmd, { "--contents", "-" })
    stdin = table.concat(vim.api.nvim_buf_get_lines(bufnr, 0, -1, false), "\n")
    if vim.bo[bufnr].endofline then
      stdin = stdin .. "\n"
    end
  end

  vim.list_extend(cmd, { "--", path })
  process.run({
    name = "git:blame-line",
    cwd = vim.fs.dirname(path),
    cmd = cmd,
    system = { stdin = stdin },
    on_exit = function(result)
      if result.code ~= 0 then
        vim.notify(vim.trim(result.stderr or "Git blame failed"), vim.log.levels.WARN)
        return
      end

      vim.notify(vim.trim(result.stdout or ""))
    end,
  })
end

---Show Git status for the current workspace
function M.status()
  require("editor.panels").toggle_changes()
end

---List saved changes to the current file relative to HEAD.
function M.file_hunks()
  local bufnr = vim.api.nvim_get_current_buf()
  local path = vim.api.nvim_buf_get_name(bufnr)
  if path == "" or vim.bo[bufnr].buftype ~= "" then
    vim.notify("Open a tracked file to view Git hunks", vim.log.levels.INFO)
    return
  end

  if vim.bo[bufnr].modified then
    vim.notify("Save the file before listing Git hunks", vim.log.levels.INFO)
    return
  end

  if vim.fn.executable("git") == 0 then
    vim.notify("Git is unavailable", vim.log.levels.WARN)
    return
  end

  local winid = vim.api.nvim_get_current_win()
  local changedtick = vim.api.nvim_buf_get_changedtick(bufnr)

  process.run({
    name = "git:file-hunks",
    cwd = vim.fs.dirname(path),
    cmd = {
      "git", "--no-pager", "--literal-pathspecs", "diff",
      "--no-ext-diff", "--no-textconv", "--no-color",
      "--unified=0", "HEAD", "--", path,
    },
    on_exit = function(result)
      if result.code ~= 0 then
        vim.notify(vim.trim(result.stderr or "Git diff failed"), vim.log.levels.WARN)
        return
      end

      if not vim.api.nvim_win_is_valid(winid)
        or vim.api.nvim_win_get_buf(winid) ~= bufnr
        or vim.api.nvim_buf_get_changedtick(bufnr) ~= changedtick
      then
        return
      end

      ---@type vim.quickfix.entry[]
      local items = {}
      local last_line = vim.api.nvim_buf_line_count(bufnr)

      for header in (result.stdout or ""):gmatch("[^\n]+") do
        local start = tonumber(header:match("^@@ %-%d+,?%d* %+(%d+)"))
        if start then
          items[#items + 1] = {
            bufnr = bufnr,
            lnum = math.max(1, math.min(start, last_line)),
            col = 1,
            text = header,
          }
        end
      end

      if #items == 0 then
        vim.notify("No Git hunks for this file", vim.log.levels.INFO)
        return
      end

      require("editor.quickfix").publish({
        title = "Git hunks: " .. vim.fs.basename(path),
        items = items,
      }, { winid = winid })
    end,
  })
end

return M

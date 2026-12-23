local M = {}
local component = require("lib.component")
local process = require("lib.process")

---Create a view of working-tree changes in the editing window's workspace.
---@param target fun(): integer?
---@return PanelComponent
function M.create(target)
  local view = component.new()
  local job = "git:changes:" .. view.bufnr
  ---@type table<integer, string>
  local paths = {}

  ---@param cwd string
  ---@param args string[]
  ---@param on_success fun(output: string)
  local function run_git(cwd, args, on_success)
    local cmd = { "git", "--no-optional-locks", "-c", "core.fsmonitor=false" }
    vim.list_extend(cmd, args)
    process.run({
      name = job,
      cwd = cwd,
      cmd = cmd,
      system = { text = false },
      on_exit = function(result)
        if not vim.api.nvim_buf_is_valid(view.bufnr) then
          return
        end
        if result.code == 0 then
          on_success(result.stdout or "")
        else
          view:render({ vim.fn.strtrans(vim.trim(result.stderr or "Git status failed")) })
        end
      end,
      on_error = function(err)
        if vim.api.nvim_buf_is_valid(view.bufnr) then
          view:render({ vim.fn.strtrans(tostring(err)) })
        end
      end,
    })
  end

  ---@param root string
  ---@param output string
  local function show_status(root, output)
    local records = vim.split(output, "\0", { plain = true, trimempty = true })
    local lines = {}
    local index = 1
    while index <= #records do
      local record = records[index]
      if record:sub(1, 3) == "## " then
        lines[#lines + 1] = vim.fn.strtrans(record:sub(4))
      else
        local status = record:sub(1, 2)
        local path = record:sub(4)
        local label = vim.fn.strtrans(path)
        if status:find("[RC]") and records[index + 1] then
          index = index + 1
          label = vim.fn.strtrans(records[index]) .. " → " .. label
        end
        lines[#lines + 1] = status .. "  " .. label
        paths[#lines] = vim.fs.joinpath(root, path)
      end
      index = index + 1
    end

    if next(paths) == nil then
      lines[#lines + 1] = "Working tree clean"
    end
    view:render(lines)
  end

  local function refresh()
    process.stop(job)
    paths = {}

    local source = target()
    if not source then
      view:render({ "Open an editing window to view changes" })
      return
    end
    if vim.fn.executable("git") == 0 then
      view:render({ "Git is unavailable" })
      return
    end

    view:render({ "Loading Git changes…" })
    local cwd = vim.api.nvim_win_call(source, vim.fn.getcwd)
    run_git(cwd, { "rev-parse", "--show-toplevel" }, function(output)
      local root = (output:gsub("\n$", ""))
      run_git(root, { "status", "--porcelain=v1", "-z", "--branch", "--untracked-files=all" },
        function(status)
          show_status(root, status)
        end)
    end)
  end

  view:map("<CR>", function()
    local path = paths[vim.api.nvim_win_get_cursor(0)[1]]
    local source = target()
    if not path or not source then
      return
    end
    if not vim.uv.fs_stat(path) then
      vim.notify("File is absent from the working tree", vim.log.levels.INFO)
      return
    end

    vim.api.nvim_set_current_win(source)
    vim.cmd.edit({ args = { path }, magic = { file = false, bar = false } })
  end, "Open changed file")
  view:map("r", refresh, "Refresh Git changes")
  vim.api.nvim_create_autocmd("BufWipeout", {
    buffer = view.bufnr,
    once = true,
    callback = function()
      process.stop(job)
    end,
  })

  refresh()
  return view
end

return M

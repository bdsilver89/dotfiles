local M = {}

local process
local cancelled = false
local last_output = {}

-- Remove ANSI escape sequences and normalize line endings.
local function clean(text)
  return text
    :gsub("\27%][^\7\27]*\7", "")
    :gsub("\27%][^\7\27]*\27\\", "")
    :gsub("\27%[[0-?]*[ -/]*[@-~]", "")
    :gsub("\r\n", "\n")
    :gsub("\r", "\n")
end

-- Interrupt the running process group.
function M.stop()
  if not process then
    return
  end

  local signal = cancelled and "sigkill" or "sigint"
  local ok, err = vim.uv.kill(-process.pid, signal)

  if not ok then
    vim.notify(err or "Unable to stop task", vim.log.levels.WARN)
    return
  end

  cancelled = true

  vim.notify(signal == "sigkill" and "Killing task..." or "Interrupting task...", vim.log.levels.WARN)
end

-- Execute an arbitrary command asynchronously.
function M.run(command)
  if process then
    vim.notify("A task is already running", vim.log.levels.WARN)
    return
  end

  local cwd = vim.fn.getcwd()
  local efm = vim.o.errorformat
  local started = vim.uv.hrtime()

  cancelled = false

  local ok, handle = pcall(
    vim.system,
    {
      "sh",
      "-c",
      "exec 2>&1\n" .. command,
    },
    {
      cwd = cwd,
      text = true,
      detach = true,
      env = {
        NO_COLOR = "1",
        TERM = "dumb",
        CLICOLOR = "0",
        CLICOLOR_FORCE = "0",
        FORCE_COLOR = "0",
        CARGO_TERM_COLOR = "never",
      },
    },
    vim.schedule_wrap(function(result)
      process = nil

      local elapsed = (vim.uv.hrtime() - started) / 1e9

      local status = cancelled and "Cancelled" or result.code == 0 and "Completed" or "Failed"

      local level = cancelled and vim.log.levels.WARN
        or result.code == 0 and vim.log.levels.INFO
        or vim.log.levels.ERROR

      local output = clean(result.stdout or "")

      local lines = vim.split(output, "\n", {
        plain = true,
      })

      if lines[#lines] == "" then
        table.remove(lines)
      end

      -- Preserve complete task output.
      last_output = {
        "$ " .. command,
        "Directory: " .. cwd,
        "",
      }

      vim.list_extend(last_output, lines)

      last_output[#last_output + 1] = ""
      last_output[#last_output + 1] = ("%s | Exit: %d | Signal: %d | %.2fs"):format(
        status,
        result.code,
        result.signal,
        elapsed
      )

      -- Populate quickfix using the original compiler configuration.
      local qf_lines = { "Task directory: " .. cwd }
      vim.list_extend(qf_lines, lines)

      vim.fn.setqflist({}, " ", {
        title = command,
        lines = qf_lines,
        efm = "%DTask directory: %f," .. efm,
      })

      vim.notify(("%s in %.2fs: %s"):format(status, elapsed, command), level)
    end)
  )

  if not ok then
    vim.notify(tostring(handle), vim.log.levels.ERROR)
    return
  end

  process = handle

  vim.notify("Running: " .. command)
end

-- Asynchronous equivalent of :make.
function M.make(args)
  args = args or ""

  local command = vim.o.makeprg

  if command:find("$*", 1, true) then
    command = command:gsub("%$%*", function()
      return args
    end)
  elseif args ~= "" then
    command = command .. " " .. args
  end

  M.run(vim.fn.expandcmd(command))
end

-- Display the most recent task output.
function M.output()
  if #last_output == 0 then
    vim.notify("No completed task output")
    return
  end

  local buf = vim.api.nvim_create_buf(false, true)

  vim.bo[buf].bufhidden = "wipe"
  vim.bo[buf].swapfile = false
  vim.bo[buf].filetype = "log"

  vim.api.nvim_buf_set_lines(buf, 0, -1, false, last_output)

  vim.bo[buf].modifiable = false

  vim.cmd("botright 12split")
  vim.api.nvim_win_set_buf(0, buf)

  vim.wo.number = false
  vim.wo.relativenumber = false
  vim.wo.signcolumn = "no"
  vim.wo.foldcolumn = "0"
  vim.wo.statuscolumn = ""
  vim.wo.winbar = ""
  vim.wo.wrap = true
  vim.wo.spell = false

  vim.keymap.set("n", "q", "<cmd>close<cr>", {
    buffer = buf,
    desc = "Close task output",
  })
end

function M.setup()
  local group = vim.api.nvim_create_augroup("Tasks", { clear = true })

  -- Commands
  vim.api.nvim_create_user_command("Make", function(opts)
    M.make(opts.args)
  end, {
    nargs = "*",
    desc = "Run make asynchronously",
  })

  vim.api.nvim_create_user_command("Task", function(opts)
    M.run(opts.args)
  end, {
    nargs = "+",
    desc = "Run asynchronous task",
  })

  vim.api.nvim_create_user_command("TaskStop", M.stop, {
    desc = "Stop running task",
  })

  vim.api.nvim_create_user_command("TaskOutput", M.output, {
    desc = "Show task output",
  })

  -- Native synchronous quickfix commands
  vim.api.nvim_create_autocmd("QuickFixCmdPost", {
    group = group,
    pattern = { "make", "grep", "grepadd" },
    callback = function()
      vim.cmd.cwindow()
    end,
  })

  -- Terminate an active task when exiting Neovim.
  vim.api.nvim_create_autocmd("VimLeavePre", {
    group = group,
    callback = function()
      if process then
        vim.uv.kill(-process.pid, "sigterm")
      end
    end,
  })

  -- Keymaps
  vim.keymap.set("n", "<leader>tm", function()
    M.make()
  end, { desc = "Async make" })

  vim.keymap.set("n", "<leader>tt", function()
    vim.ui.input({ prompt = "Task: " }, function(command)
      if command and command ~= "" then
        M.run(command)
      end
    end)
  end, { desc = "Run task" })

  vim.keymap.set("n", "<leader>to", M.output, {
    desc = "Task output",
  })

  vim.keymap.set("n", "<leader>ts", M.stop, {
    desc = "Stop task",
  })

  vim.keymap.set("n", "<C-c>", function()
    return process and "<cmd>TaskStop<cr>" or "<C-c>"
  end, {
    expr = true,
    desc = "Interrupt running task",
  })
end

return M

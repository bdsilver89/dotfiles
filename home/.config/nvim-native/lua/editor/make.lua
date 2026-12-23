---@class MakeOptions
---@field winid? integer Target window for location list
---@field open? boolean Automatically display results

---@class MakeRequest
---@field cmd string[] Shell commands and arguments
---@field cwd string Working directory
---@field efm string Error format
---@field title string Quickfix title
---@field opts MakeOptions

local M = {}
local process = require("lib.process")
local quickfix = require("editor.quickfix")

---@type MakeRequest?
local last_request

---@type string[]?
local last_output

---Construct a shell command from makeprg and command arguments.
---@param args string
---@return string[]
local function make_command(args)
  local program = vim.o.makeprg

  local command, count = program:gsub("%$%*", function()
    return args
  end)

  if count == 0 then
    command = command .. " " .. args
  end

  -- protect shell backslashes from Ex command expansion.
  command = vim.fn.expandcmd((command:gsub("\\", "\\\\")))

  local cmd = { vim.o.shell }
  vim.list_extend(cmd, vim.fn.split(vim.o.shellcmdflag))

  -- merge stdout and stderr while preserving output order
  cmd[#cmd + 1] = "{\n" .. command .. "\n} 2>&1"

  return cmd
end

---Remove ANSI control sequences and normalize line endings
---@param output string
---@return string
local function clean_output(output)
  return (output
    :gsub("\27%[[0-?]*[ -/]*[@-~]", "")
    :gsub("\r\n", "\n")
    :gsub("\r", "\n"))
end

---Parse build output relative to the original build directory.
---@param output string
---@param request MakeRequest
---@return vim.quickfix.entry[]
local function parse_output(output, request)
  local lines = vim.split(clean_output(output), "\n", {
    plain = true,
    trimempty = true,
  })

  if #lines == 0 then
    return {}
  end

  -- seed the quickfix directory stack with the build directory
  table.insert(lines, 1, "MakeCwd " .. request.cwd)

  local items = vim.fn.getqflist({
    lines = lines,
    efm = "%DMakeCwd %f," .. request.efm,
  }).items

  -- remove the synthetic directory entry
  table.remove(items, 1)

  return items
end

---Execute a captured build request.
---@param request MakeRequest
local function execute(request)
  if process.running("make") then
    vim.notify("A build is already running", vim.log.levels.WARN)
    return
  end

  if vim.o.autowrite or vim.o.autowriteall then
    vim.cmd.wall()
  end

  ---@type string[]
  local chunks = {}

  last_request = request
  last_output = chunks

  ---Collect process output.
  ---@param err? string
  ---@param data? string
  local function collect(err, data)
    if err then
      chunks[#chunks + 1] = err
    end

    if data then
      chunks[#chunks + 1] = data
    end
  end

  vim.notify("Started " .. request.title)

  process.run({
    name = "make",
    cwd = request.cwd,
    cmd = request.cmd,

    system = {
      stdout = collect,
      stderr = collect,
    },

    on_exit = function(result, job)
      local items = parse_output(table.concat(chunks), request)

      quickfix.publish({
        title = request.title,
        items = items,
      }, request.opts)

      local level = result.code == 0
        and vim.log.levels.INFO
        or vim.log.levels.ERROR

      vim.notify(
        ("Build exited with %d (%.2fs)"):format(
          result.code,
          job.elapsed_ms / 1000
        ),
        level
      )
    end,
  })
end

---Run the current buffer's configured build command.
---@param args? string
---@param opts? MakeOptions
function M.run(args, opts)
  args = args or ""
  opts = opts or {}

  execute({
    cmd = make_command(args),
    cwd = vim.fn.getcwd(),
    efm = vim.o.errorformat,
    title = "Make: " .. vim.o.makeprg .. " " .. args,
    opts = opts,
  })
end

---Repeat the previous build with its original configuration.
function M.repeat_last()
  if not last_request then
    vim.notify("No previous build", vim.log.levels.WARN)
    return
  end

  execute(last_request)
end

---Cancel the current build
function M.stop()
  if process.stop("make") then
    vim.notify("Build cancelled")
  end
end

---Display captured build output in a scratch buffer.
function M.log()
  if not last_output then
    vim.notify("No build output", vim.log.levels.WARN)
    return
  end

  local output = clean_output(table.concat(last_output))
  local lines = vim.split(output, "\n", { plain = true })

  local buf = vim.api.nvim_create_buf(false, true)

  vim.api.nvim_buf_set_name(buf, "Make log " .. buf)
  vim.api.nvim_buf_set_lines(buf, 0, -1, false, lines)

  vim.bo[buf].bufhidden = "wipe"
  vim.bo[buf].filetype = "log"
  vim.bo[buf].modifiable = false

  vim.cmd("botright sbuffer " .. buf)

  vim.keymap.set("n", "q", "<cmd>close<cr>", {
    buffer = buf,
    desc = "Close build log",
  })
end

vim.api.nvim_create_user_command("Make", function(args)
  M.run(args.args, { open = not args.bang })
end, { 
  desc = "Run asynchronous make",
  nargs = "*",
  bang = true,
  complete = "file",
})

vim.api.nvim_create_user_command("LMake", function(args)
  M.run(args.args, {
    winid = vim.api.nvim_get_current_win(),
    open = not args.bang,
  })
end, { 
  desc = "Run asynchronous make into location list",
  nargs = "*",
  bang = true,
  complete = "file",
})

vim.api.nvim_create_user_command("MakeLast", M.repeat_last, { 
  desc = "Repeat previous build",
})

vim.api.nvim_create_user_command("MakeStop", M.stop, { 
  desc = "Cancel current build",
})

vim.api.nvim_create_user_command("MakeLog", M.log, { 
  desc = "Show build output",
})

vim.keymap.set("n", "<leader>mm", ":Make ", { desc = "Make" })
vim.keymap.set("n", "<leader>mr", M.repeat_last, { desc = "Repeat make" })
vim.keymap.set("n", "<leader>ms", M.stop, { desc = "Stop make" })
vim.keymap.set("n", "<leader>ml", M.log, { desc = "Show build log" })

vim.keymap.set("n", "<C-c>", function()
  return process.running("make") and "<cmd>MakeStop<cr>" or "<C-c>"
end, { desc = "Interrupt active build", expr = true })

return M

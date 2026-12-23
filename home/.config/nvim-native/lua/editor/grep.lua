---@class GrepOptions
---@field cwd? string Search directory
---@field winid? integer Target window for location list results
---@field open? boolean Automatically display results
---@field literal? boolean Perform a fixed-string search

local M = {}
local process = require("lib.process")
local quickfix = require("editor.quickfix")

---Construct a shell command using the configured grep program.
---@param pattern string
---@param directory string
---@param literal? boolean
---@return string[]
local function grep_command(pattern, directory, literal)
	local program = vim.o.grepprg
	local executable = program:match("^%S+")
	local args = {}

	-- standard grep requires an explicit recursive search flag
	if executable and vim.fn.fnamemodify(executable, ":t") == "grep" then
		args[#args + 1] = "-r"
	end

	if literal then
		args[#args + 1] = "-F"
	end

	args[#args + 1] = "--"
	args[#args + 1] = vim.fn.shellescape(pattern)
	args[#args + 1] = vim.fn.shellescape(directory)

	local arguments = table.concat(args, " ")

	local command, count = program:gsub("%$%*", function()
		return arguments
	end)

	if count == 0 then
		command = command .. " " .. arguments
	end

	local cmd = { vim.o.shell }
	vim.list_extend(cmd, vim.fn.split(vim.o.shellcmdflag))
	cmd[#cmd + 1] = command

	return cmd
end

---Parse grep output relative to the original search directory.
---@param output string
---@param directory string
---@param format string
---@return vim.quickfix.entry[]
local function parse_output(output, directory, format)
  output = output
    :gsub("\27%[[0-?]*[ -/]*[@-~]", "")
    :gsub("\r\n", "\n")

  local lines = vim.split(output, "\n", {
    plain = true,
    trimempty = true,
  })

  if #lines == 0 then
    return {}
  end

  -- seed the quickfix directory stack with the search directory
  table.insert(lines, 1, "GrepCwd " .. directory)

  local items = vim.fn.getqflist({
    lines = lines,
    efm = "%DGrepCwd %f," .. format,
  }).items

  -- remove the synthetic directory entry
  table.remove(items, 1)

  return items
end

---Search files asynchronously using the configured grep program.
---@param pattern string
---@param opts? GrepOptions
function M.search(pattern, opts)
	opts = opts or {}

	if pattern == "" then
		return
	end

	if vim.o.grepprg == "internal" then
		vim.notify("Use :vimgrep for internal grep", vim.log.levels.WARN)
		return
	end

	local directory = vim.fn.fnamemodify(opts.cwd or vim.fn.getcwd(), ":p")

	local format = vim.o.grepformat

	process.run({
		name = "grep",
		cwd = directory,
		cmd = grep_command(pattern, directory, opts.literal),

		on_exit = function(result)
			if result.code ~= 0 and result.code ~= 1 then
				vim.notify(result.stderr or "Grep failed", vim.log.levels.ERROR)
				return
			end

      local items = parse_output(
        result.stdout or "",
        directory,
        format
      )

			quickfix.publish({
				title = "Grep: " .. pattern,
				items = items,
			}, {
				winid = opts.winid,
				open = opts.open,
			})

			if result.code == 1 then
				vim.notify("No matches found")
			end
		end,
	})
end

---Search for the word under the cursor as a literal string.
function M.word()
	M.search(vim.fn.expand("<cword>"), {
		literal = true,
	})
end

---Cancel the active grep job.
function M.stop()
	process.stop("grep")
end

vim.api.nvim_create_user_command("Grep", function(args)
	M.search(args.args, {
		open = not args.bang,
	})
end, {
	desc = "Asynchronous project grep",
	nargs = "+",
	bang = true,
})

vim.api.nvim_create_user_command("LGrep", function(args)
	M.search(args.args, {
		winid = vim.api.nvim_get_current_win(),
		open = not args.bang,
	})
end, {
	desc = "Asynchronous location list grep",
	nargs = "+",
	bang = true,
})

vim.api.nvim_create_user_command("GrepStop", M.stop, { desc = "Cancel active grep" })

vim.keymap.set("n", "<leader>gg", ":Grep ", { desc = "Grep project" })
vim.keymap.set("n", "<leader>gl", ":LGrep ", { desc = "Grep to location list" })
vim.keymap.set("n", "<leader>gw", M.word, { desc = "Grep word" })
vim.keymap.set("n", "<leader>gs", M.stop, { desc = "Stop grep" })

return M

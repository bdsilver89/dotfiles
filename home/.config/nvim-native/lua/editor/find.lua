local M = {}
local process = require("lib.process")

---File caches indexed by working directory.
---@type table<string, string[]>
local cache = {}

---Select the best available file discovery command.
---@return string[]?
local function discovery_command()
	for _, executable in ipairs({ "fd", "fdfind" }) do
		if vim.fn.executable(executable) == 1 then
			return {
				executable,
				"--type",
				"file",
				"--hidden",
				"--exclude",
				".git",
				"--color",
				"never",
				"--print0",
			}
		end
	end

	if vim.fn.has("win32") == 0 and vim.fn.executable("find") == 1 then
		return {
			"find",
			".",
			"-name",
			".git",
			"-prune",
			"-o",
			"-type",
			"f",
			"-print0",
		}
	end

	return nil
end

---Refresh the file cache asynchronously.
---@param cwd? string
function M.refresh(cwd)
	local directory = cwd or vim.fn.getcwd()
	local name = "find:" .. directory

	if process.running(name) then
		return
	end

	local cmd = discovery_command()
	if not cmd then
		vim.notify_once("No file discovery executable available", vim.log.levels.WARN)
		return
	end

	process.run({
		name = name,
		cwd = directory,
		cmd = cmd,
		system = { text = false },

		on_exit = function(result)
			if result.code ~= 0 then
				vim.notify(result.stderr or "File discovery failed", vim.log.levels.ERROR)
				return
			end

			local files = vim.split(result.stdout or "", "\0", {
				plain = true,
				trimempty = true,
			})

			cache[directory] = vim.tbl_map(function(path)
				return (path:gsub("^%.[/\\]", ""))
			end, files)

			-- refresh completion if the finder is still open
			if
				vim.fn.getcwd() == directory
				and vim.fn.getcmdtype() == ":"
				and vim.fn.getcmdline():match("^%s*find%s")
			then
				vim.fn.wildtrigger()
			end
		end,
	})
end

---Return fuzzy file matches for the native find command
---@param pattern string
---@param cmdcomplete boolean Whether command-line completion is active
---@return string[]
function M.find(pattern, cmdcomplete)
	local cwd = vim.fn.getcwd()

	if not cmdcomplete and vim.fn.filereadable(pattern) == 1 then
		return { pattern }
	end

	local files = cache[cwd]
	if not files then
		M.refresh(cwd)
		return {}
	end

	if pattern == "" then
		return files
	end

	return vim.fn.matchfuzzy(files, pattern)
end

---Open the native fuzzy file finder.
function M.open()
	M.refresh()
	vim.api.nvim_feedkeys(":find ", "n", false)
end

vim.o.findfunc = M.find

vim.api.nvim_create_user_command("FindRefresh", function()
	M.refresh()
end, { desc = "Refresh file discovery cache" })

vim.keymap.set("n", "<leader>ff", M.open, { desc = "Find files" })

return M

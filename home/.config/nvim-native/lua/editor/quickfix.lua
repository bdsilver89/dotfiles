---@class QuickfixOptions
---@field winid? integer Target window ID for location list
---@field open? boolean Automatically display results

local M = {}

---Toggle the quickfix window.
function M.toggle_quickfix()
	local info = vim.fn.getqflist({ winid = 0 })

	if info.winid ~= 0 then
		vim.cmd.cclose()
	else
		vim.cmd.copen()
	end
end

---Toggle the location list for the current window.
function M.toggle_loclist()
	local info = vim.fn.getloclist(0, { winid = 0, nr = 0 })

	if info.winid ~= 0 then
		vim.cmd.lclose()
	elseif info.nr > 0 then
		vim.cmd.lopen()
	else
		vim.notify("No location list", vim.log.levels.INFO)
	end
end

---Publish results and create a new list in quickfix history.
---@param results vim.fn.setqflist.what
---@param opts? QuickfixOptions
function M.publish(results, opts)
	opts = opts or {}

	if opts.winid then
		if not vim.api.nvim_win_is_valid(opts.winid) then
			return
		end

		vim.fn.setloclist(opts.winid, {}, " ", results)

		if opts.open ~= false then
			vim.api.nvim_win_call(opts.winid, function()
				vim.cmd.lwindow()
			end)
		end
	else
		vim.fn.setqflist({}, " ", results)

		if opts.open ~= false then
			vim.cmd.cwindow()
		end
	end
end

-- Window toggles
vim.keymap.set("n", "<leader>xq", M.toggle_quickfix, { desc = "Toggle quickfix" })
vim.keymap.set("n", "<leader>xl", M.toggle_loclist, { desc = "Toggle location list" })

-- Diagnostics
vim.keymap.set("n", "<leader>xd", function()
	vim.diagnostic.setloclist()
end, { desc = "Buffer diagnostics" })

vim.keymap.set("n", "<leader>xD", function()
	vim.diagnostic.setqflist()
end, { desc = "Workspace diagnostics" })

-- Quickfix history
vim.keymap.set("n", "<leader>xo", "<cmd>colder<cr>", { desc = "Older quickfix list" })
vim.keymap.set("n", "<leader>xn", "<cmd>cnewer<cr>", { desc = "Newer quickfix list" })

return M

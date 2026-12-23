local group = vim.api.nvim_create_augroup("config", { clear = true })

vim.filetype.add({
  filename = {
    ["compose.yaml"] = "yaml.docker-compose",
    ["compose.yml"] = "yaml.docker-compose",
    ["docker-compose.yaml"] = "yaml.docker-compose",
    ["docker-compose.yml"] = "yaml.docker-compose",
  },
})

vim.api.nvim_create_autocmd({ "TextYankPost", "TextPutPost" }, {
	group = group,
	desc = "Highlight yanks",
	callback = function()
		vim.hl.hl_op()
	end,
})

vim.api.nvim_create_autocmd("CmdlineChanged", {
	group = group,
	desc = "Automatic command-line completion",
	pattern = ":",
	callback = function()
		vim.fn.wildtrigger()
	end,
})

vim.api.nvim_create_autocmd("BufReadPost", {
	group = group,
	callback = function(event)
		if vim.bo[event.buf].buftype ~= "" then
			return
		end

		if vim.tbl_contains({ "gitcommit", "gitrebase" }, vim.bo[event.buf].filetype) then
			return
		end

		local mark = vim.api.nvim_buf_get_mark(event.buf, '"')
		local count = vim.api.nvim_buf_line_count(event.buf)

		if mark[1] > 0 and mark[1] <= count then
			pcall(vim.api.nvim_win_set_cursor, 0, mark)
		end
	end,
})

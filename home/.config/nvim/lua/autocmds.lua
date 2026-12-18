local group = vim.api.nvim_create_augroup("config", { clear = true })

vim.api.nvim_create_autocmd({ "TextYankPost", "TextPutPost" }, {
  group = group,
  desc = "Highlight affected text",
  callback = function()
    vim.hl.hl_op()
  end,
})

vim.api.nvim_create_autocmd("BufReadPost", {
  group = group,
  desc = "Restore last cursor position",
  callback = function(ev)
    if vim.bo[ev.buf].buftype ~= "" then
      return
    end

    if vim.tbl_contains({ "gitcommit", "gitrebase" }, vim.bo[ev.buf].filetype) then
      return
    end

    local mark = vim.api.nvim_buf_get_mark(ev.buf, '"')
    local count = vim.api.nvim_buf_line_count(ev.buf)

    if mark[1] > 0 and mark[1] <= count then
      pcall(vim.api.nvim_win_set_cursor, 0, mark)
    end
  end,
})

vim.api.nvim_create_autocmd("FileType", {
  group = group,
  pattern = { "help", "qf", "checkhealth", "man", "lspinfo" },
  desc = "Close temporary windows with q",
  callback = function(ev)
    vim.keymap.set("n", "q", "<cmd>close<cr>", {
      buffer = ev.buf,
      silent = true,
      desc = "Close window",
    })
  end,
})

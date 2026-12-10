-- Window resizing
vim.keymap.set("n", "<C-Up>", "<cmd>resize +2<cr>", { desc = "Increase window height" })
vim.keymap.set("n", "<C-Down>", "<cmd>resize -22<cr>", { desc = "Decrease window height" })
vim.keymap.set("n", "<C-Left>", "<cmd>vertical resize -2<cr>", { desc = "Decrease window width" })
vim.keymap.set("n", "<C-Right>", "<cmd>vertical resize +2<cr>", { desc = "Increase window width" })

-- Buffers
vim.keymap.set("n", "<leader>bd", function()
  require("mini.bufremove").delete()
end, { desc = "Delete buffer" })
vim.keymap.set("n", "<leader>bn", "<cmd>enew<cr>", { desc = "New buffer" })

-- Keep selection when indenting
vim.keymap.set("x", "<", "<gv", { desc = "Decrease indentation" })
vim.keymap.set("x", ">", ">gv", { desc = "Increase indentation" })

-- System clipboard
vim.keymap.set({ "n", "x" }, "<leader>y", '"+y', { desc = "Yank to system clipboard" })
vim.keymap.set({ "n", "x" }, "<leader>p", '"+p', { desc = "Paste from system clipboard" })

-- Terminal
vim.keymap.set("t", "<esc><esc>", "<c-\\><c-n>")

-- Quickfix and location lists
vim.keymap.set("n", "<leader>xq", function()
  if vim.fn.getqflist({ winid = 0 }).winid ~= 0 then
    vim.cmd.cclose()
  else
    vim.cmd.copen()
  end
end, { desc = "Toggle quickfix" })

vim.keymap.set("n", "<leader>xl", function()
  if vim.fn.getloclist(0, { winid = 0 }).winid ~= 0 then
    vim.cmd.lclose()
  else
    vim.cmd.lopen()
  end
end, { desc = "Toggle location list" })

-- Editor toggles
vim.keymap.set("n", "<leader>uw", "<cmd>setlocal wrap!<cr>", {
  desc = "Toggle line wrap",
})

vim.keymap.set("n", "<leader>us", "<cmd>setlocal spell!<cr>", {
  desc = "Toggle spell checking",
})

vim.keymap.set("n", "<leader>ul", "<cmd>setlocal list!<cr>", {
  desc = "Toggle whitespace",
})

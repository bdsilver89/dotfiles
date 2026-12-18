vim.keymap.set("n", "j", "v:count == 0 ? 'gj' : 'j'", { desc = "Down", expr = true, silent = true })
vim.keymap.set("n", "<Down>", "v:count == 0 ? 'gj' : 'j'", { desc = "Down", expr = true, silent = true })
vim.keymap.set("n", "k", "v:count == 0 ? 'gk' : 'k'", { desc = "Up", expr = true, silent = true })
vim.keymap.set("n", "<Up>", "v:count == 0 ? 'gk' : 'k'", { desc = "Up", expr = true, silent = true })

-- Window resizing
vim.keymap.set("n", "<C-Up>", "<cmd>resize +2<cr>", { desc = "Increase window height" })
vim.keymap.set("n", "<C-Down>", "<cmd>resize -2<cr>", { desc = "Decrease window height" })
vim.keymap.set("n", "<C-Left>", "<cmd>vertical resize -2<cr>", { desc = "Decrease window width" })
vim.keymap.set("n", "<C-Right>", "<cmd>vertical resize +2<cr>", { desc = "Increase window width" })

vim.keymap.set("n", "<leader>w", "<cmd>w<cr>", { desc = "Writer buffer" })
vim.keymap.set("n", "<leader>q", "<cmd>q<cr>", { desc = "Close window" })
vim.keymap.set("n", "<leader>-", "<c-w>s", { desc = "Split window below" })
vim.keymap.set("n", "<leader>|", "<c-w>v", { desc = "Split window right" })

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

-- Native multicursor
vim.keymap.set("n", "<Esc>", function()
  vim.cmd.nohlsearch()
  vim.api.nvim_buf_clear_namespace(0, vim.api.nvim_create_namespace("nvim.multicursor"), 0, -1)
end, { desc = "Clear search and multicursors" })

-- Completion, inline completion and snippets
vim.keymap.set({ "i", "s" }, "<Tab>", function()
  if vim.fn.pumvisible() == 1 then
    return "<C-n>"
  elseif vim.snippet.active({ direction = 1 }) then
    return "<cmd>lua vim.snippet.jump(1)<cr>"
  elseif vim.lsp.inline_completion.get() then
    return ""
  end
  return "<Tab>"
end, { expr = true, desc = "Next item" })

vim.keymap.set({ "i", "s" }, "<S-Tab>", function()
  if vim.fn.pumvisible() == 1 then
    return "<C-p>"
  elseif vim.snippet.active({ direction = -1 }) then
    return "<cmd>lua vim.snippet.jump(-1)<cr>"
  end
  return "<S-Tab>"
end, { expr = true, desc = "Previous item" })

vim.keymap.set("i", "<CR>", function()
  if vim.fn.pumvisible() == 1 and vim.fn.complete_info({ "selected" }).selected ~= -1 then
    return "<C-y>"
  end
  return "<CR>"
end, { expr = true, desc = "Confirm selected completion" })

vim.keymap.set("i", "<C-y>", function()
  if vim.fn.pumvisible() == 1 then
    return "<C-y>"
  elseif vim.lsp.inline_completion.get() then
    return ""
  end
  return "<C-y>"
end, { expr = true, desc = "Confirm selected completion" })

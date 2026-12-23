-- Buffers
vim.keymap.set("n", "<leader>bw", "<cmd>write<cr>", { desc = "Save buffer" })
vim.keymap.set("n", "<leader>bd", "<cmd>bdelete<cr>", { desc = "Delete buffer" })
vim.keymap.set("n", "<leader>ba", "<cmd>wall<cr>", { desc = "Save all buffers" })

-- Windows
vim.keymap.set("n", "<C-h>", "<C-w>h", { desc = "Left window" })
vim.keymap.set("n", "<C-j>", "<C-w>j", { desc = "Lower window" })
vim.keymap.set("n", "<C-k>", "<C-w>k", { desc = "Upper window" })
vim.keymap.set("n", "<C-l>", "<C-w>l", { desc = "Right window" })

vim.keymap.set("n", "<leader>wv", "<cmd>vsplit<cr>", { desc = "Vertical split" })
vim.keymap.set("n", "<leader>ws", "<cmd>split<cr>", { desc = "Horizontal split" })
vim.keymap.set("n", "<leader>wq", "<cmd>close<cr>", { desc = "Close window" })
vim.keymap.set("n", "<leader>wo", "<cmd>only<cr>", { desc = "Close other windows" })
vim.keymap.set("n", "<leader>we", "<C-w>=", { desc = "Equalize windows" })
vim.keymap.set("n", "<leader>wb", function()
  require("editor.buffers").toggle()
end, { desc = "Toggle Buffers sidebar" })
vim.keymap.set("n", "<leader>wf", function()
  require("editor.explorer").toggle()
end, { desc = "Toggle Files sidebar" })
vim.keymap.set("n", "<leader>wt", function()
  require("editor.outline").toggle()
end, { desc = "Toggle Structure sidebar" })
vim.keymap.set("n", "<leader>wc", function()
  require("editor.panels").toggle_calls()
end, { desc = "Toggle Calls sidebar" })
vim.keymap.set("n", "<leader>wg", function()
  require("editor.panels").toggle_changes()
end, { desc = "Toggle Git Changes sidebar" })

-- Search and cursors
local mc_ns = vim.api.nvim_create_namespace("nvim.multicursor")
vim.keymap.set("n", "<Esc>", function()
	vim.cmd.nohlsearch()
	vim.api.nvim_buf_clear_namespace(0, mc_ns, 0, -1)
	return "<Esc>"
end, { expr = true, silent = true, desc = "Clear hlsearch and multicursors" })

-- Indentation
vim.keymap.set("x", "<", "<gv", { desc = "Outdent" })
vim.keymap.set("x", ">", ">gv", { desc = "Indent" })

-- Pickers
vim.keymap.set("n", "<leader>fb", ":buffer", { desc = "Find buffers" })
vim.keymap.set("n", "<leader>fh", ":help", { desc = "Find help" })
vim.keymap.set("n", "<leader>fe", "<cmd>edit .<cr>", { desc = "Browse directory" })

-- Terminal
vim.keymap.set("t", "<Esc><Esc>", "<C-\\><C-n>", { desc = "Leave terminal mode" })

-- Toggles
vim.keymap.set("n", "<leader>uw", function()
	vim.wo.wrap = not vim.wo.wrap
end, { desc = "Toggle wrap" })

vim.keymap.set("n", "<leader>ur", function()
	vim.wo.relativenumber = not vim.wo.relativenumber
end, { desc = "Toggle relative numbers" })

vim.keymap.set("n", "<leader>us", function()
	vim.wo.spell = not vim.wo.spell
end, { desc = "Toggle spell checking" })

-- IDE
vim.keymap.set("n", "<leader>p", function()
  require("editor.palette").open()
end, { desc = "Open command palette" })

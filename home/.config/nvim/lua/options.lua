-- Appearance
vim.o.cursorline = true
vim.o.winborder = "rounded"
vim.o.pumheight = 10
vim.o.wrap = false
vim.o.list = true
vim.o.listchars = {
  tab = "» ",
  trail = "·",
  nbsp = "␣",
  extends = "›",
  precedes = "‹",
}
vim.o.jumpoptions = "clean,view"
vim.o.smoothscroll = true

-- Navigation
vim.o.scrolloff = 8
vim.o.sidescrolloff = 8

-- Indentation
vim.o.expandtab = true
vim.o.tabstop = 4
vim.o.shiftwidth = 4
vim.o.softtabstop = -1

-- Search
vim.o.ignorecase = true
vim.o.smartcase = true
vim.o.inccommand = "split"

-- Windows
vim.o.splitbelow = true
vim.o.splitright = true

-- Persistence
vim.o.undofile = true
vim.o.confirm = true

-- Responsiveness
vim.o.updatetime = 250
vim.o.timeoutlen = 400

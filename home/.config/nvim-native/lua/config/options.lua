-- Appearance
vim.o.termguicolors = true
vim.o.number = true
vim.o.relativenumber = true
vim.o.cursorline = true
vim.o.signcolumn = "yes"
vim.o.laststatus = 3
vim.o.showtabline = 0
vim.o.winborder = "rounded"
vim.o.pumborder = "rounded"
vim.o.pumheight = 10
vim.o.fillchars = { eob = " " }

-- Indentation
vim.o.expandtab = true
vim.o.tabstop = 2
vim.o.shiftwidth = 2
vim.o.softtabstop = -1
vim.o.shiftround = true

-- Windows and scrolling
vim.o.splitbelow = true
vim.o.splitright = true
vim.o.splitkeep = "screen"
vim.o.scrolloff = 8
vim.o.sidescrolloff = 8
vim.o.wrap = false
vim.o.linebreak = true

-- Search
vim.o.ignorecase = true
vim.o.smartcase = true
vim.o.infercase = true
vim.o.incsearch = true
vim.o.hlsearch = true
vim.o.inccommand = "split"

-- Editting
vim.o.undofile = true
vim.o.confirm = true
vim.o.virtualedit = "block"
vim.opt.iskeyword:append("-")

-- Completion
vim.o.autocomplete = true
vim.o.autocompletedelay = 100
vim.o.completeopt = { "menu", "menuone", "noselect", "fuzzy", "popup" }
vim.o.complete = { ".", "w", "b", "u" }

vim.o.wildmenu = true
vim.o.wildmode = "noselect:lastused,full"
vim.o.wildoptions = { "pum", "fuzzy" }

-- Timing
vim.o.updatetime = 250
vim.o.timeoutlen = 500

-- Clipboard
vim.o.clipboard = "unnamedplus"

-- UI2
require("vim._core.ui2").enable({
  enable = true,
  msg = {
    targets = {
      progress = "msg",
    },
  },
})

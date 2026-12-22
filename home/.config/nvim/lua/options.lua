-- Leader
vim.g.mapleader = " "
vim.g.maplocalleader = " "

-- Persistence
vim.o.undofile = true

-- Line numbers
vim.o.number = true
vim.o.relativenumber = true

-- Cursor and scrolling
vim.o.cursorline = true
vim.o.scrolloff = 8
vim.o.sidescrolloff = 8
vim.o.virtualedit = "block"

-- Indentation
vim.o.expandtab = true
vim.o.tabstop = 2
vim.o.shiftwidth = 2
vim.o.softtabstop = -1

-- Wrapping
vim.o.wrap = false
vim.o.linebreak = true
vim.o.breakindent = true

-- Search
vim.o.ignorecase = true
vim.o.smartcase = true
vim.o.inccommand = "nosplit"

-- Folding
vim.o.foldmethod = "expr"
vim.o.foldexpr = vim.treesitter.foldexpr
vim.o.foldlevel = 99
vim.o.foldlevelstart = 99
vim.o.foldcolumn = "1"
vim.o.fillchars = {
  fold = " ",
  foldopen = "▾",
  foldclose = "▸",
  -- foldsep = "│",
  -- foldinner = "│",
  foldsep = " ",
  foldinner = " ",
  eob = " ",
}

vim.o.foldtext = function()
  local line = vim.fn.getline(vim.v.foldstart)
  local count = vim.v.foldend - vim.v.foldstart + 1

  return {
    { line, "Folded" },
    { ("  … %d lines"):format(count), "Comment" },
  }
end

-- Whitespace
vim.o.list = true
vim.o.listchars = {
  tab = "» ",
  trail = "·",
  extends = "›",
  precedes = "‹",
  nbsp = "␣",
}

-- Splits
vim.o.splitbelow = true
vim.o.splitright = true
vim.o.splitkeep = "screen"

-- UI
vim.o.signcolumn = "yes"
vim.o.laststatus = 3
vim.o.pumheight = 10

-- Behavior
vim.o.clipboard = "unnamedplus"
vim.o.updatetime = 250
vim.o.timeoutlen = 500

-- Completion
vim.o.autocomplete = true
vim.o.complete = "o,.,w,b,u,t"
vim.o.completeopt = { "menu", "menuone", "noselect", "fuzzy", "popup" }

-- Messages
require("vim._core.ui2").enable({
  enable = true,
  msg = {
    targets = {
      progress = "msg",
    },
  },
})

vim.g.mapleader = " "
vim.g.maplocalleader = " "

require("options")
require("keymaps")
require("autocmds")
require("ui")
require("packages")
require("lsp")

require("directory").setup()
require("tasks").setup()

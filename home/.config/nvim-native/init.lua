vim.g.mapleader = " "
vim.g.maplocalleader = " "

require("config.options")
require("config.keymaps")
require("config.autocmds")

require("editor.quickfix")
require("editor.find")
require("editor.grep")
require("editor.make")
require("editor.completion")
require("editor.snippets")

require("config.lsp")

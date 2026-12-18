require("mini.git").setup()

require("mini.diff").setup({
  view = {
    style = "sign",
    signs = {
      add = "+",
      change = "~",
      delete = "-",
    },
  },
})

vim.keymap.set("n", "<leader>gd", function()
  MiniDiff.toggle_overlay()
end, { desc = "Toggle diff overlay" })

vim.cmd.packadd("nvim.difftool")

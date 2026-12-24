local function gh(x)
  return "https://github.com/" .. x
end

vim.pack.add({
  { src = gh("neovim/nvim-lspconfig") },
  { src = gh("nvim-treesitter/nvim-treesitter") },
  { src = gh("nvim-treesitter/nvim-treesitter-textobjects") },
  { src = gh("nvim-mini/mini.nvim") },
  { src = gh("folke/snacks.nvim") },
  { src = gh("stevearc/conform.nvim") },
  { src = gh("mfussenegger/nvim-jdtls") },
  { src = gh("MeanderingProgrammer/render-markdown.nvim") },
})

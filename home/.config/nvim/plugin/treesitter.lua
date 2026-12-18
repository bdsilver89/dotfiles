local parsers = {
  -- System
  "cpp",
  "rust",
  "go",
  "gomod",
  "gowork",
  "cmake",
  "make",

  -- JVM
  "java",

  -- Python
  "python",

  -- Shell
  "bash",

  -- Web
  "javascript",
  "typescript",
  "tsx",
  "html",
  "css",
  "scss",
  "jsdoc",

  -- Configuration
  "json",
  "yaml",
  "toml",
  "dockerfile",
  "ini",
  "xml",
  "terraform",
  "hcl",

  -- Git
  "gitcommit",
  "gitignore",
  "git_config",
  "git_rebase",

  -- Miscellaneous
  "sql",
  "regex",
}

-- Parser installation
require("nvim-treesitter").install(parsers)

-- Highlighting and folding
vim.api.nvim_create_autocmd("FileType", {
  group = vim.api.nvim_create_augroup("config_treesitter", { clear = true }),
  callback = function(ev)
    if vim.bo[ev.buf].buftype ~= "" then
      return
    end

    local lang = vim.treesitter.language.get_lang(vim.bo[ev.buf].filetype)

    if not lang or not vim.treesitter.language.add(lang) then
      return
    end

    vim.treesitter.start(ev.buf, lang)
  end,
})

vim.o.foldmethod = "expr"
vim.o.foldexpr = "v:lua.vim.treesitter.foldexpr()"
vim.o.foldlevelstart = 99

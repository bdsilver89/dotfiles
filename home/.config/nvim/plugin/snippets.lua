local snippets = require("mini.snippets")

snippets.setup({
  snippets = {
    snippets.gen_loader.from_file(vim.fn.stdpath("config") .. "/snippets/global.json"),
    snippets.gen_loader.from_lang(),
  },

  mappings = {
    expand = "<C-j>",
    jump_next = "",
    jump_prev = "",
    stop = "",
  },

  expand = {
    insert = function(snippet)
      vim.snippet.expand(snippet.body)
    end,
  },
})

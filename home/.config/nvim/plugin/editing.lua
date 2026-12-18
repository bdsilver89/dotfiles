require("mini.ai").setup({
  mappings = {
    around_next = "",
    inside_next = "",
    around_last = "",
    inside_last = "",
  },
})

require("mini.surround").setup()

require("mini.pairs").setup()

require("mini.align").setup()

require("mini.splitjoin").setup()

require("mini.move").setup()

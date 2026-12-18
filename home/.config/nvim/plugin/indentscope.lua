local scope = require("mini.indentscope")

scope.setup({
  symbol = "│",
  draw = {
    animation = scope.gen_animation.none(),
  },
})

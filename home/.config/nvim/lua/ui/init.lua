require("vim._core.ui2").enable({
  msg = {
    targets = {
      default = "cmd",
      progress = "msg",
    },
  },
})

require("ui.highlights").setup()
require("ui.statusline").setup()
require("ui.statuscolumn").setup()
require("ui.winbar").setup()
require("ui.foldtext").setup()

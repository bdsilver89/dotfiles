local M = {}

local loaded = false

function M.fzf()
  local fzf = require("fzf-lua")

  if loaded then
    return fzf
  end
  loaded = true

  fzf.setup({
    defaults = {
      file_icons = false,
    },
    winopts = {
      height = 0.85,
      width = 0.85,
      border = "rounded",
    },
    keymap = {
      fzf = {
        ["ctrl-a"] = "select-all",
        ["ctrl-r"] = "deselect-all",
      },
    },
    actions = {
      files = {
        true,
        ["ctrl-q"] = {
          fn = require("fzf-lua.actions").file_sel_to_qf,
          prefix = "select-all",
        },
      },
    },
  })

  fzf.register_ui_select()

  return fzf
end

return M

local M = {}

function M.setup()
  vim.o.number = true
  vim.o.relativenumber = true
  vim.o.numberwidth = 4

  vim.o.signcolumn = "yes:2"
  vim.o.foldcolumn = "1"

  vim.opt.fillchars:append({
    foldopen = "▾",
    foldclose = "▸",
    foldsep = "│",
    foldinner = "│",
    -- foldsep = " ",
    -- foldinner = " ",
  })

  vim.o.statuscolumn = "%s%=%l%C "
end

return M

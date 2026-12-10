local M = {}

function M.render()
  local line = vim.fn.getline(vim.v.foldstart)
  local count = vim.v.foldend - vim.v.foldstart + 1

  return {
    { line, "Folded" },
    { ("  … %d lines"):format(count), "Comment" },
  }
end

function M.setup()
  vim.o.foldtext = M.render
  vim.opt.fillchars:append({
    fold = " ",
  })
end

return M

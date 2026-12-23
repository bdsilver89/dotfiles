local M = {}

local directory = vim.fs.joinpath(vim.fn.stdpath("state"), "sessions")

---Save the current workspace layout as a named session.
---@param name string
function M.save(name)
  name = vim.trim(name)
  if not name:match("^[%w][%w_-]*$") then
    vim.notify("Start the session name with a letter or digit and use only letters, digits, underscores, or hyphens", vim.log.levels.WARN)
    return
  end

  vim.fn.mkdir(directory, "p")
  local path = vim.fs.joinpath(directory, name .. ".vim")

  local options = vim.o.sessionoptions
  vim.opt.sessionoptions:remove("terminal")
  local ok, err = pcall(vim.cmd.mksession, {
    args = { path },
    magic = { file = false, bar = false },
  })
  vim.o.sessionoptions = options

  if not ok then
    vim.notify(tostring(err), vim.log.levels.WARN)
    return
  end

  vim.notify("Saved session " .. name)
end

---Select and restore a saved workspace session.
function M.select()
  ---@type string[]
  local names = {}

  if vim.fn.isdirectory(directory) == 1 then
    for filename, kind in vim.fs.dir(directory) do
      local name = filename:match("^([%w][%w_-]*)%.vim$")
      if kind == "file" and name then
        names[#names + 1] = name
      end
    end
  end

  if #names == 0 then
    vim.notify("No saved sessions", vim.log.levels.INFO)
    return
  end

  table.sort(names)
  vim.ui.select(names, { prompt = "Restore workspace session" }, function(name)
    if not name then
      return
    end

    for _, buffer in ipairs(vim.fn.getbufinfo({ bufmodified = 1 })) do
      if vim.bo[buffer.bufnr].buftype == "" then
        vim.notify("Save your modified buffers before restoring a session", vim.log.levels.WARN)
        return
      end
    end

    vim.cmd.source({
      args = { vim.fs.joinpath(directory, name .. ".vim") },
      magic = { file = false, bar = false },
    })
  end)
end

return M

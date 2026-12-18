local M = {}

local modes = {
  n = { "NORMAL", "UiModeNormal" },
  i = { "INSERT", "UiModeInsert" },
  v = { "VISUAL", "UiModeVisual" },
  V = { "V-LINE", "UiModeVisual" },
  ["\22"] = { "V-BLOCK", "UiModeVisual" },
  s = { "SELECT", "UiModeVisual" },
  S = { "S-LINE", "UiModeVisual" },
  ["\19"] = { "S-BLOCK", "UiModeVisual" },
  R = { "REPLACE", "UiModeReplace" },
  c = { "COMMAND", "UiModeCommand" },
  t = { "TERMINAL", "UiModeTerminal" },
}

local function mode()
  local current = vim.api.nvim_get_mode().mode
  local value = modes[current] or modes[current:sub(1, 1)]

  if not value then
    return current:upper()
  end

  return ("%%#%s# %s %%*"):format(value[2], value[1])
end

local function diagnostics(buf)
  if not vim.diagnostic.is_enabled({ bufnr = buf }) then
    return ""
  end

  return vim.diagnostic.status(buf)
end

local function lsp(buf)
  local names = {}

  for _, client in ipairs(vim.lsp.get_clients({ bufnr = buf })) do
    if client.name ~= "snippets" then
      names[#names + 1] = client.name
    end
  end

  if #names == 0 then
    return ""
  end

  table.sort(names)

  return "%#UiActive#" .. table.concat(names, ", "):gsub("%%", "%%%%") .. "%*"
end

local function git(buf)
  local summary = vim.b[buf].minigit_summary
  if not summary or not summary.head_name then
    return ""
  end

  local branch = summary.head_name
  if branch == "HEAD" and summary.head then
    branch = summary.head:sub(1, 7)
  end

  return "%#UiGitBranch#" .. branch:gsub("%%", "%%%%") .. "%*"
end

local function diff(buf)
  local summary = vim.b[buf].minidiff_summary

  if not summary then
    return ""
  end

  local parts = {}

  if (summary.add or 0) > 0 then
    parts[#parts + 1] = "%#UiGitAdd#+" .. summary.add
  end

  if (summary.change or 0) > 0 then
    parts[#parts + 1] = "%#UiGitChange#~" .. summary.change
  end

  if (summary.delete or 0) > 0 then
    parts[#parts + 1] = "%#UiGitDelete#-" .. summary.delete
  end

  return table.concat(parts, " ") .. "%*"
end

function M.render()
  local win = vim.g.statusline_winid or 0
  local buf = vim.api.nvim_win_get_buf(win)

  return table.concat({
    mode(),
    "%<",
    git(buf),
    diff(buf),
    diagnostics(buf),
    "%*",
    "%=",
    lsp(buf),
    "%y",
    "%4l:%-3c",
    "%4P ",
  }, " ")
end

function M.setup()
  vim.o.laststatus = 3
  vim.o.showmode = false
  vim.o.statusline = "%!v:lua.require'ui.statusline'.render()"

  local group = vim.api.nvim_create_augroup("config_ui_statusline", { clear = true })

  vim.api.nvim_create_autocmd("User", {
    group = group,
    pattern = {
      "MiniGitUpdated",
      "MiniDiffUpdated",
    },
    callback = function()
      vim.cmd.redrawstatus()
    end,
  })

  vim.api.nvim_create_autocmd({
    "ModeChanged",
    "LspAttach",
    "LspDetach",
    "DiagnosticChanged",
  }, {
    group = group,
    callback = function()
      vim.schedule(function()
        vim.cmd.redrawstatus()
      end)
    end,
  })
end

return M

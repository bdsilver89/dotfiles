local M = {}

function M.setup()
  local function apply()
    local groups = {
      -- Editor modes
      UiModeNormal = "Title",
      UiModeInsert = "DiagnosticOk",
      UiModeVisual = "DiagnosticWarn",
      UiModeReplace = "DiagnosticError",
      UiModeCommand = "DiagnosticInfo",
      UiModeTerminal = "Special",

      -- Git
      UiGitBranch = "Special",
      UiGitAdd = "Added",
      UiGitChange = "Changed",
      UiGitDelete = "Removed",

      -- Breadcrumbs
      UiPath = "Directory",
      UiFilename = "Title",
      UiSymbol = "Identifier",
      UiSeparator = "Comment",

      -- Development state
      UiActive = "DiagnosticOk",
      UiPending = "DiagnosticWarn",
      UiInactive = "Comment",

      -- LSP
      LspReferenceText = "Visual",
      LspReferenceRead = "Visual",
      LspReferenceWrite = "Underlined",
    }

    for name, link in pairs(groups) do
      vim.api.nvim_set_hl(0, name, { link = link })
    end
  end

  vim.api.nvim_create_autocmd("ColorScheme", {
    group = vim.api.nvim_create_augroup("UiHighlights", { clear = true }),
    callback = apply,
  })

  apply()
end

return M

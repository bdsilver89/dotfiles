--- Native ESLint language server configuration.
---@type vim.lsp.Config
return {
  cmd = { "vscode-eslint-language-server", "--stdio" },

  filetypes = {
    "javascript",
    "javascriptreact",
    "typescript",
    "typescriptreact",
    "vue",
    "svelte",
    "astro",
    "htmlangular",
  },

  root_markers = {
    {
      "eslint.config.js",
      "eslint.config.mjs",
      "eslint.config.cjs",
      "eslint.config.ts",
      "eslint.config.mts",
      "eslint.config.cts",
      ".eslintrc",
      ".eslintrc.js",
      ".eslintrc.cjs",
      ".eslintrc.json",
      ".eslintrc.yaml",
      ".eslintrc.yml",
    },
  },

  workspace_required = true,

  settings = {
    validate = "on",
    run = "onType",
    format = false,
    quiet = false,

    workingDirectory = {
      mode = "auto",
    },

    codeActionOnSave = {
      enable = false,
    },

    codeAction = {
      disableRuleComment = {
        enable = true,
        location = "separateLine",
      },
      showDocumentation = {
        enable = true,
      },
    },
  },

  --- Provide ESLint with its workspace boundary.
  ---@param _ lsp.InitializeParams
  ---@param config vim.lsp.ClientConfig
  before_init = function(_, config)
    if not config.root_dir then
      return
    end

    config.settings = config.settings or {}
    config.settings.workspaceFolder = {
      uri = vim.uri_from_fname(config.root_dir),
      name = vim.fs.basename(config.root_dir),
    }
  end,

  handlers = {
    ["eslint/noLibrary"] = function()
      vim.notify("ESLint library not found", vim.log.levels.WARN)
      return {}
    end,

    ["eslint/probeFailed"] = function()
      return {}
    end,

    ["eslint/openDoc"] = function(_, result)
      if result and result.url then
        vim.ui.open(result.url)
      end

      return {}
    end,
  },
}

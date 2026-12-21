local conform = require("conform")
local format_on_save = true

conform.setup({
  formatters_by_ft = {
    -- Systems
    c = { "clang_format" },
    cpp = { "clang_format" },
    rust = { "rustfmt" },
    go = { "goimports", "gofmt", stop_after_first = true },
    cmake = { "cmake_format" },

    -- Python
    python = { "ruff_format" },

    -- Shell
    sh = { "shfmt" },

    -- Web
    javascript = { "prettier" },
    javascriptreact = { "prettier" },
    typescript = { "prettier" },
    typescriptreact = { "prettier" },
    html = { "prettier" },
    css = { "prettier" },
    scss = { "prettier" },

    -- Configuration
    lua = { "stylua" },
    json = { "prettier" },
    jsonc = { "prettier" },
    yaml = { "prettier" },
    toml = { "taplo" },

    -- Documentation
    markdown = { "prettier" },
  },

  default_format_opts = {
    lsp_format = "fallback",
  },

  format_on_save = function()
    if format_on_save then
      return { timeout_ms = 1000 }
    end
  end,
})

vim.keymap.set({ "n", "x" }, "<leader>cf", function()
  conform.format({ async = true })
end, { desc = "Format code" })

vim.keymap.set("n", "<leader>uf", function()
  format_on_save = not format_on_save
  vim.notify("Format on save: " .. (format_on_save and "enabled" or "disabled"))
end, { desc = "Toggle format on save" })

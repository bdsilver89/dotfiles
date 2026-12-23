--- Lua language server configuration.
--- Adds Neovim-specific runtime information only for our own config.
---@type vim.lsp.Config
return {
  cmd = { "lua-language-server" },

  filetypes = { "lua" },

  --- Resolve the workspace, including symlinked Neovim configurations.
  ---@param bufnr integer
  ---@param on_dir fun(root_dir?: string)
  root_dir = function(bufnr, on_dir)
    local config = vim.fn.stdpath("config")
    local root = vim.uv.fs_realpath(config) or config
    local filename = vim.api.nvim_buf_get_name(bufnr)
    local path = vim.uv.fs_realpath(filename) or filename

    if vim.fs.relpath(root, path) then
      on_dir(root)
      return
    end

    on_dir(vim.fs.root(bufnr, {
      { ".luarc.json", ".luarc.jsonc" },
      {
        ".luacheckrc",
        ".stylua.toml",
        "stylua.toml",
        "selene.toml",
        "selene.yml",
      },
      ".git",
    }))
  end,

  settings = {
    Lua = {
      hint = {
        enable = true,
        semicolon = "Disable",
      },
      codeLens = {
        enable = true,
      },
    },
  },

  --- Configure the Neovim runtime without affecting other Lua projects.
  ---@param _ lsp.InitializeParams
  ---@param config vim.lsp.ClientConfig
  before_init = function(_, config)
    local path = vim.fn.stdpath("config")
    local root = vim.uv.fs_realpath(path) or path

    if config.root_dir ~= root then
      return
    end

    config.settings = vim.tbl_deep_extend(
      "force",
      config.settings or {},
      {
        Lua = {
          runtime = {
            version = "LuaJIT",
            path = {
              "?.lua",
              "?/init.lua",
              "lua/?.lua",
              "lua/?/init.lua",
            },
          },
          workspace = {
            checkThirdParty = false,
            library = {
              vim.env.VIMRUNTIME,
            },
          },
          telemetry = {
            enable = false,
          },
        },
      }
    )
  end,
}

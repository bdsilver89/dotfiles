return {
  settings = {
    Lua = {
      runtime = {
        version = 'LuaJIT',
        path = {
          'lua/?.lua',
          'lua/?/init.lua',
        },
      },
      diagnostics = {
        globals = { 'vim' },
      },
      workspace = {
        checkThirdParty = false,
        library = {
          vim.env.VIMRUNTIME,
          -- Uncomment to include types for installed plugins (slower startup):
          -- '${3rd}/luv/library',
          -- '${3rd}/busted/library',
        },
      },
      telemetry = {
        enable = false,
      },
    },
  },
}

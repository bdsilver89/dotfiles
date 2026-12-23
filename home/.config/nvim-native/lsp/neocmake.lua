---@type vim.lsp.Config
return {
  cmd = { "neocmakelsp", "stdio" },
  filetypes = { "cmake" },
  root_markers = {
    { ".neocmake.toml", "CMakePresets.json" },
    ".git",
    "CMakeLists.txt",
  },
}


---@type vim.lsp.Config
return {
  cmd = {
    "clangd",
    "--background-index",
    "--j=4",
    "--clang-tidy",
    "--completion-style=detailed",
  },
  filetypes = { "c", "cpp", "objc", "objcpp", "cuda" },
  root_markers = {
    { ".clangd", "compile_commands.json", "compile_flags.txt" },
    ".git",
    { "CMakeLists.txt", "meson.build", "Makefile" },
  },
}

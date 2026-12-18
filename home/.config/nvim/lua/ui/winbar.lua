local M = {}

local scopes = {
  -- C / C++
  namespace_definition = true,
  class_specifier = true,
  struct_specifier = true,
  function_definition = true,

  -- Java
  class_declaration = true,
  interface_declaration = true,
  enum_declaration = true,
  record_declaration = true,
  method_declaration = true,
  constructor_declaration = true,

  -- Python
  class_definition = true,

  -- Rust
  mod_item = true,
  impl_item = true,
  trait_item = true,
  struct_item = true,
  enum_item = true,
  function_item = true,

  -- Go / JavaScript / TypeScript
  function_declaration = true,
  method_definition = true,
  type_spec = true,

  -- Lua / Bash
  function_statement = true,
}

local function symbol_name(node, buf)
  local name = node:field("name")[1]

  -- C / C++ function declarators
  if not name then
    name = node:field("declarator")[1]

    while name do
      local child = name:field("declarator")[1]

      if not child then
        break
      end

      name = child
    end
  end

  -- Rust impl blocks
  if not name and node:type() == "impl_item" then
    name = node:field("type")[1]
  end

  if name then
    return vim.treesitter.get_node_text(name, buf)
  end
end

local function breadcrumbs(win, buf)
  local cursor = vim.api.nvim_win_get_cursor(win)

  local ok, node = pcall(vim.treesitter.get_node, {
    bufnr = buf,
    pos = { cursor[1] - 1, cursor[2] },
    ignore_injections = true,
  })

  if not ok then
    return ""
  end

  local symbols = {}

  while node do
    if scopes[node:type()] then
      local name = symbol_name(node, buf)

      if name and name ~= "" then
        table.insert(symbols, 1, name)
      end
    end

    node = node:parent()
  end

  return table.concat(symbols, " › ")
end

local function update()
  local win = vim.api.nvim_get_current_win()
  local buf = vim.api.nvim_win_get_buf(win)

  -- Exclude special buffers and floating windows
  if
    vim.bo[buf].buftype ~= ""
    or vim.bo[buf].filetype == "directory"
    or vim.api.nvim_win_get_config(win).relative ~= ""
  then
    vim.wo[win].winbar = ""
    return
  end

  local path = "%#UiFilename#%f %m%r%*"
  local context = breadcrumbs(win, buf):gsub("[%c]", " "):gsub("%%", "%%%%")

  local bar = path

  if context ~= "" then
    bar = bar .. "%=%#UiSymbol#" .. context .. "%*"
  end

  bar = "%<" .. bar .. " "

  if vim.wo[win].winbar ~= bar then
    vim.wo[win].winbar = bar
  end
end

function M.setup()
  vim.go.winbar = ""

  vim.api.nvim_create_autocmd({
    "BufWinEnter",
    "BufFilePost",
    "WinEnter",
    "FileType",
    "CursorHold",
    "InsertLeave",
  }, {
    group = vim.api.nvim_create_augroup("UiWinbar", { clear = true }),
    callback = update,
  })

  update()
end

return M

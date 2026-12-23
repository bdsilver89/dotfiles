local M = {}

---@type table<string, string>
local symbol_icons = {
  Class = "◇",
  Constant = "◆",
  Constructor = "ƒ",
  Enum = "≡",
  Field = "•",
  Function = "ƒ",
  Interface = "◇",
  Method = "ƒ",
  Module = "▣",
  Namespace = "▣",
  Property = "•",
  Struct = "◇",
  Variable = "•",
}

---Return an icon for an LSP symbol kind.
---@param kind string?
---@return string
function M.symbol(kind)
  return symbol_icons[kind or ""] or "·"
end

---@type table<string, string>
local file_icons = {
  directory = "▣",
  file = "▪",
  link = "↗",
}

---Return an icon for a filesystem entry.
---@param kind string
---@return string
function M.file(kind)
  return file_icons[kind] or file_icons.file
end

return M

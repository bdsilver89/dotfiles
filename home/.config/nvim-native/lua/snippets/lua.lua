---@type Native.SnippetDefinitions
local snippets = {
  mod = [[
local M = {}

$0

return M]],

  req = 'local ${1:module} = require("${2:path}")$0',

  fn = [[
function ${1:name}(${2:args})
	$0
end]],

  lfn = [[
local function ${1:name}(${2:args})
	$0
end]],

  mfn = [[
function M.${1:name}(${2:args})
	$0
end]],

  ["if"] = [[
if ${1:condition} then
	$0
end]],

  ifelse = [[
if ${1:condition} then
	${2}
else
	$0
end]],

  fori = [[
for ${1:i} = ${2:1}, ${3:limit} do
	$0
end]],

  forip = [[
for ${1:i}, ${2:value} in ipairs(${3:items}) do
	$0
end]],

  forp = [[
for ${1:key}, ${2:value} in pairs(${3:items}) do
	$0
end]],

  ["while"] = [[
while ${1:condition} do
	$0
end]],

  pcall = "local ok, result = pcall(${1:fn}, ${2:args})$0",

  -- LuaCATS annotations
  class = "---@class ${1:Name}$0",
  field = "---@field ${1:name} ${2:type}$0",
  param = "---@param ${1:name} ${2:type}$0",
  ret = "---@return ${1:type}$0",
  type = "---@type ${1:type}$0",
  alias = "---@alias ${1:name} ${2:type}$0",
  generic = "---@generic ${1:T}$0",

  -- Neovim
  map = [[
vim.keymap.set("${1:n}", "${2:lhs}", ${3:rhs}, {
	desc = "${4:Description}",
})$0]],

  augroup = [[
local group = vim.api.nvim_create_augroup("${1:Name}", {
	clear = true,
})$0]],

  autocmd = [[
vim.api.nvim_create_autocmd("${1:Event}", {
	desc = "${2:Description}",
	callback = function(event)
		$0
	end,
})]],

  cmd = [[
vim.api.nvim_create_user_command("${1:Name}", function(args)
	$0
end, {
	desc = "${2:Description}",
})]],

  inspect = "vim.print(${1:value})$0",
  notify = 'vim.notify("${1:message}", vim.log.levels.${2:INFO})$0',
  schedule = [[
vim.schedule(function()
	$0
end)]],

  async = [[
vim.async.run(function()
	$0
end)]],
}

return snippets


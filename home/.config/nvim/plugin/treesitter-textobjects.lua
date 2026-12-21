require("nvim-treesitter-textobjects").setup({
  select = {
    lookahead = true,
  },
  move = {
    set_jumps = true,
  },
})

local select = require("nvim-treesitter-textobjects.select")
local move = require("nvim-treesitter-textobjects.move")
local swap = require("nvim-treesitter-textobjects.swap")

local function map(modes, lhs, fn, query, desc)
  vim.keymap.set(modes, lhs, function()
    fn(query, "textobjects")
  end, { desc = desc })
end

for key, name in pairs({
  k = "block",
  c = "class",
  ["?"] = "conditional",
  f = "function",
  o = "loop",
  a = "parameter",
}) do
  local label = name == "parameter" and "argument" or name
  map({ "x", "o" }, "a" .. key, select.select_textobject, "@" .. name .. ".outer", "around " .. label)
  map({ "x", "o" }, "i" .. key, select.select_textobject, "@" .. name .. ".inner", "inside " .. label)
end

for key, obj in pairs({
  k = { "@block.outer", "block" },
  f = { "@function.outer", "function" },
  a = { "@parameter.inner", "argument" },
}) do
  local query, label = obj[1], obj[2]
  local upper = key:upper()
  map({ "n", "x", "o" }, "]" .. key, move.goto_next_start, query, "Next " .. label .. " start")
  map({ "n", "x", "o" }, "]" .. upper, move.goto_next_end, query, "Next " .. label .. " end")
  map({ "n", "x", "o" }, "[" .. key, move.goto_previous_start, query, "Previous " .. label .. " start")
  map({ "n", "x", "o" }, "[" .. upper, move.goto_previous_end, query, "Previous " .. label .. " end")
  map("n", ">" .. upper, swap.swap_next, query, "Swap next " .. label)
  map("n", "<" .. upper, swap.swap_previous, query, "Swap previous " .. label)
end

local clue = require("mini.clue")

clue.setup({
  triggers = {
    -- Leader mappings
    { mode = { "n", "x" }, keys = "<Leader>" },

    -- Navigation
    { mode = "n", keys = "[" },
    { mode = "n", keys = "]" },

    -- Native commands
    { mode = { "n", "x" }, keys = "g" },
    { mode = { "n", "x" }, keys = "z" },

    -- Marks
    { mode = { "n", "x" }, keys = "'" },
    { mode = { "n", "x" }, keys = "`" },

    -- Registers
    { mode = { "n", "x" }, keys = '"' },
    { mode = { "i", "c" }, keys = "<C-r>" },

    -- Window commands
    { mode = "n", keys = "<C-w>" },

    -- Native completion
    { mode = "i", keys = "<C-x>" },
  },

  clues = {
    -- Native command descriptions
    clue.gen_clues.square_brackets(),
    clue.gen_clues.builtin_completion(),
    clue.gen_clues.g(),
    clue.gen_clues.marks(),
    clue.gen_clues.registers(),
    clue.gen_clues.windows(),
    clue.gen_clues.z(),

    -- Native multicursor
    { mode = "n", keys = "zq", desc = "Place cursors using motion" },
    { mode = "x", keys = "zq", desc = "Place cursors within selection" },
    { mode = "n", keys = "gQ", desc = "Restore multicursors" },
    { mode = "n", keys = "[C", desc = "Previous cursor" },
    { mode = "n", keys = "]C", desc = "Next cursor" },

    -- Leader groups
    { mode = "n", keys = "<Leader>b", desc = "+Buffers" },
    { mode = "n", keys = "<Leader>c", desc = "+Code" },
    { mode = "x", keys = "<Leader>c", desc = "+Code" },
    { mode = "n", keys = "<Leader>ce", desc = "+Extract" },
    { mode = "x", keys = "<Leader>ce", desc = "+Extract" },
    { mode = "n", keys = "<Leader>d", desc = "+Debug" },
    { mode = "n", keys = "<Leader>f", desc = "+Find" },
    { mode = "n", keys = "<Leader>g", desc = "+Git" },
    { mode = "n", keys = "<Leader>l", desc = "+LSP" },
    { mode = "n", keys = "<Leader>s", desc = "+Search" },
    { mode = "n", keys = "<Leader>sl", desc = "+Location List" },
    { mode = "n", keys = "<Leader>t", desc = "+Tasks" },
    { mode = "n", keys = "<Leader>u", desc = "+UI" },
    { mode = "n", keys = "<Leader>x", desc = "+Lists" },
  },

  window = {
    delay = 300,
    config = {
      border = "rounded",
    },
  },
})

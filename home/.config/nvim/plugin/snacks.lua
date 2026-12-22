require("snacks").setup({
  -- bigfile = { enabled = true },
  -- dashboard = { enabled = true },
  explorer = {
    enabled = true,
    replace_netrw = false,
  },
  indent = {
    enabled = true,
    animate = {
      enabled = false,
    },
  },
  -- input = { enabled = true },
  -- notifier = { enabled = true },
  picker = {
    enabled = true,
    win = {
      input = {
        bo = { autocomplete = false },
      },
    },
  },
  -- quickfile = { enabled = true },
  -- scope = { enabled = true },
  scroll = { enabled = false },
  -- statuscolumn = { enabled = true },
  words = { enabled = true },
})

-- stylua: ignore start
-- pickers and explorer
vim.keymap.set("n", "<leader><space>", function() Snacks.picker.smart() end, { desc = "Smart find files" })
vim.keymap.set("n", "<leader>,", function() Snacks.picker.buffers() end, { desc = "Buffers" } )
vim.keymap.set("n", "<leader>/", function() Snacks.picker.grep() end, { desc = "Grep" })
vim.keymap.set("n", "<leader>:", function() Snacks.picker.command_history() end, {desc = "Command history" })
vim.keymap.set("n", "<leader>e", function() Snacks.explorer() end, { desc = "File explorer" })

-- find
vim.keymap.set("n", "<leader>fb", function() Snacks.picker.buffers() end, { desc= "Buffers" })
vim.keymap.set("n", "<leader>fc", function() Snacks.picker.files({ cwd = vim.fn.stdpath("config") }) end, { desc= "Find config file" })
vim.keymap.set("n", "<leader>ff", function() Snacks.picker.files() end, { desc= "Find files" })
vim.keymap.set("n", "<leader>fg", function() Snacks.picker.git_files() end, { desc= "Find git files" })
vim.keymap.set("n", "<leader>fp", function() Snacks.picker.projects() end, { desc= "Find projects" })
vim.keymap.set("n", "<leader>fr", function() Snacks.picker.recents() end, { desc= "Recent" })

-- git
vim.keymap.set("n", "<leader>gb", function() Snacks.picker.git_branches() end, { desc= "Git branches" })
vim.keymap.set("n", "<leader>gl", function() Snacks.picker.git_log() end, { desc= "Git log" })
vim.keymap.set("n", "<leader>gL", function() Snacks.picker.git_log_line() end, { desc= "Git log line" })
vim.keymap.set("n", "<leader>gs", function() Snacks.picker.git_status() end, { desc= "Git status" })
vim.keymap.set("n", "<leader>gS", function() Snacks.picker.git_stash() end, { desc= "Git stash" })
vim.keymap.set("n", "<leader>gd", function() Snacks.picker.git_diff() end, { desc= "Git diff" })
vim.keymap.set("n", "<leader>gf", function() Snacks.picker.git_log_file() end, { desc= "Git log file" })

-- gh
vim.keymap.set("n", "<leader>gi", function() Snacks.picker.gh_issue() end, { desc = "Github issues (open)" })
vim.keymap.set("n", "<leader>gI", function() Snacks.picker.gh_issue({ statue = "all" }) end, { desc = "Github issues (all)" })
vim.keymap.set("n", "<leader>gp", function() Snacks.picker.gh_pr() end, { desc = "Github pull requests (open)" })
vim.keymap.set("n", "<leader>gP", function() Snacks.picker.gh_pr({ statue = "all" }) end, { desc = "Github pull requests (all)" })

-- grep
vim.keymap.set("n", "<leader>sb", function() Snacks.picker.lines() end, { desc = "Buffer lines" })
vim.keymap.set("n", "<leader>sB", function() Snacks.picker.grep_buffers() end, { desc = "Grep open buffers" })
vim.keymap.set("n", "<leader>sg", function() Snacks.picker.grep() end, { desc = "Grep" })
vim.keymap.set({ "n", "x" }, "<leader>sw", function() Snacks.picker.grep_word() end, { desc = "Visual selection or word" })

-- search
vim.keymap.set("n", '<leader>s"', function() Snacks.picker.registers() end, { desc = "Registers" })
vim.keymap.set("n", "<leader>s/", function() Snacks.picker.search_history() end, { desc = "Search history" })
vim.keymap.set("n", "<leader>sa", function() Snacks.picker.autocmds() end, { desc = "Autocmds" })
vim.keymap.set("n", "<leader>sb", function() Snacks.picker.lines() end, { desc = "Buffer lines" })
vim.keymap.set("n", "<leader>sc", function() Snacks.picker.command_history() end, { desc = "Comamnd history" })
vim.keymap.set("n", "<leader>sC", function() Snacks.picker.commands() end, { desc = "Comamnds" })
vim.keymap.set("n", "<leader>sd", function() Snacks.picker.diagnostics() end, { desc = "Diagnostics" })
vim.keymap.set("n", "<leader>sD", function() Snacks.picker.diagnostics_buffer() end, { desc = "Buffer diagnostics" })
vim.keymap.set("n", "<leader>sh", function() Snacks.picker.help() end, { desc = "Help pages" })
vim.keymap.set("n", "<leader>sH", function() Snacks.picker.highlights() end, { desc = "Highlights" })
vim.keymap.set("n", "<leader>si", function() Snacks.picker.icons() end, { desc = "Icons" })
vim.keymap.set("n", "<leader>sj", function() Snacks.picker.jumps() end, { desc = "Jumps" })
vim.keymap.set("n", "<leader>sk", function() Snacks.picker.keymaps() end, { desc = "Keymaps" })
vim.keymap.set("n", "<leader>sl", function() Snacks.picker.loclist() end, { desc = "Location list" })
vim.keymap.set("n", "<leader>sm", function() Snacks.picker.marks() end, { desc = "Marks" })
vim.keymap.set("n", "<leader>sM", function() Snacks.picker.man() end, { desc = "Man pages" })
vim.keymap.set("n", "<leader>sq", function() Snacks.picker.qflist() end, { desc = "Quickfix list" })
vim.keymap.set("n", "<leader>sR", function() Snacks.picker.resume() end, { desc = "Resume" })
vim.keymap.set("n", "<leader>su", function() Snacks.picker.undo() end, { desc = "Undo history" })
vim.keymap.set("n", "<leader>uC", function() Snacks.picker.colorschemes() end, { desc = "Colorschemes" })

-- lsp
vim.keymap.set("n", "gd", function() Snacks.picker.lsp_definitions() end, { desc = "Goto definition" })
vim.keymap.set("n", "gD", function() Snacks.picker.lsp_declarations() end, { desc = "Goto declarations" })
vim.keymap.set("n", "grr", function() Snacks.picker.lsp_references() end, { desc = "References" })
vim.keymap.set("n", "gri", function() Snacks.picker.lsp_implementations() end, { desc = "Goto implementation" })
vim.keymap.set("n", "grt", function() Snacks.picker.lsp_type_definitions() end, { desc = "Goto type definition" })
vim.keymap.set("n", "gai", function() Snacks.picker.lsp_incoming_calls() end, { desc = "Calls incoming" })
vim.keymap.set("n", "gao", function() Snacks.picker.lsp_outgoing_calls() end, { desc = "Calls outgoing" })
vim.keymap.set("n", "gO", function() Snacks.picker.lsp_symbols() end, { desc = "Document symbols" })
vim.keymap.set("n", "gW", function() Snacks.picker.lsp_workspace_symbols() end, { desc = "Workspace symbols" })

-- other
vim.keymap.set({ "n", "v" }, "<leader>gB", function() Snacks.gitbrowse() end, { desc = "Git browse" })
vim.keymap.set("n", "<leader>gg", function() Snacks.lazygit() end, { desc = "Lazygit" })
vim.keymap.set({ "n", "t" }, "]]", function() Snacks.words.jump(vim.v.count1) end, { desc = "Next reference" })
vim.keymap.set({ "n", "t" }, "[[", function() Snacks.words.jump(-vim.v.count1) end, { desc = "Prev reference" })
vim.keymap.set("n", "<C-/>", function() Snacks.terminal() end, { desc = "Terminal" })
vim.keymap.set("n", "<C-_>", function() Snacks.terminal() end, { desc = "which_key_ignore" })

-- toggles
Snacks.toggle.diagnostics():map("<leader>ud")
Snacks.toggle.line_number():map("<leader>ul")
Snacks.toggle.treesitter():map("<leader>uT")
Snacks.toggle.inlay_hints():map("<leader>uh")
Snacks.toggle.indent():map("<leader>ug")
Snacks.toggle.option("spell", { name = "Spelling" }):map("<leader>us")
Snacks.toggle.option("wrap", { name = "Wrap" }):map("<leader>uw")
Snacks.toggle.option("relativenumber", { name = "Relative Number" }):map("<leader>uL")
Snacks.toggle.option("background", { off = "light", on = "dark", name = "Dark background" }):map("<leader>ub")
Snacks.toggle.option("conceallevel", { off = 0, on = vim.o.conceallevel > 0 and vim.o.conceallevel or 2 }):map("<leader>uc")

-- stylua: ignore end

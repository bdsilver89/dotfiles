local fzf = require("fzf-lua")

fzf.setup({
  defaults = {
    file_icons = false,
  },
  winopts = {
    height = 0.85,
    width = 0.85,
    border = "rounded",
  },
})

fzf.register_ui_select()

local function project(picker)
  return function()
    picker({
      cwd = vim.fs.root(0, ".git") or vim.fn.getcwd(),
    })
  end
end

-- Files and search
vim.keymap.set("n", "<leader><leader>", project(fzf.global), { desc = "Global search" })
vim.keymap.set("n", "<leader>ff", project(fzf.files), { desc = "Find files" })
vim.keymap.set("n", "<leader>fg", project(fzf.live_grep), { desc = "Grep project" })
vim.keymap.set("n", "<leader>fw", project(fzf.grep_cword), { desc = "Find word" })
vim.keymap.set("n", "<leader>fb", fzf.buffers, { desc = "Find buffers" })
vim.keymap.set("n", "<leader>fr", fzf.oldfiles, { desc = "Recent files" })
vim.keymap.set("n", "<leader>fl", fzf.blines, { desc = "Find buffer lines" })
vim.keymap.set("n", "<leader>fR", fzf.resume, { desc = "Resume search" })

-- Code intelligence
vim.keymap.set("n", "<leader>fs", fzf.lsp_document_symbols, { desc = "Document symbols" })
vim.keymap.set("n", "<leader>fS", fzf.lsp_live_workspace_symbols, { desc = "Workspace symbols" })
vim.keymap.set("n", "<leader>fd", fzf.diagnostics_document, { desc = "Document diagnostics" })
vim.keymap.set("n", "<leader>fD", fzf.diagnostics_workspace, { desc = "Workspace diagnostics" })
vim.keymap.set("n", "<leader>ft", fzf.treesitter, { desc = "Tree-sitter symbols" })

-- Git
vim.keymap.set("n", "<leader>gs", project(fzf.git_status), { desc = "Git status" })
vim.keymap.set("n", "<leader>gl", project(fzf.git_commits), { desc = "Git log" })
vim.keymap.set("n", "<leader>gL", fzf.git_bcommits, { desc = "Buffer Git log" })
vim.keymap.set("n", "<leader>gb", project(fzf.git_branches), { desc = "Git branches" })
vim.keymap.set("n", "<leader>gh", project(fzf.git_hunks), { desc = "Git hunks" })

-- Editor
vim.keymap.set("n", "<leader>fh", fzf.helptags, { desc = "Find help" })
vim.keymap.set("n", "<leader>fk", fzf.keymaps, { desc = "Find keymaps" })
vim.keymap.set("n", "<leader>fc", fzf.commands, { desc = "Find commands" })
vim.keymap.set("n", "<leader>fq", fzf.quickfix, { desc = "Find quickfix entries" })
vim.keymap.set("n", "<leader>fm", fzf.marks, { desc = "Find marks" })
vim.keymap.set("n", "<leader>fj", fzf.jumps, { desc = "Find jumps" })
vim.keymap.set("n", "<leader>fu", fzf.undotree, { desc = "Find undo history" })
vim.keymap.set("n", "<leader>fp", fzf.builtin, { desc = "Find pickers" })

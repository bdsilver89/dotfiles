local fzf = require("picker").fzf

local function pick(name, opts)
  return function()
    fzf()[name](opts and opts() or nil)
  end
end

local function project()
  return {
    cwd = vim.fs.root(0, ".git") or vim.fn.getcwd(),
  }
end

-- Load fzf-lua on the first vim.ui.select call
vim.ui.select = function(...)
  fzf()
  return vim.ui.select(...)
end

-- Files and search
vim.keymap.set("n", "<leader><leader>", pick("global", project), { desc = "Global search" })
vim.keymap.set("n", "<leader>ff", pick("files", project), { desc = "Find files" })
vim.keymap.set("n", "<leader>fg", pick("live_grep", project), { desc = "Grep project" })
vim.keymap.set("n", "<leader>fw", pick("grep_cword", project), { desc = "Find word" })
vim.keymap.set("n", "<leader>fb", pick("buffers"), { desc = "Find buffers" })
vim.keymap.set("n", "<leader>fr", pick("oldfiles"), { desc = "Recent files" })
vim.keymap.set("n", "<leader>fl", pick("blines"), { desc = "Find buffer lines" })
vim.keymap.set("n", "<leader>fR", pick("resume"), { desc = "Resume search" })

-- Code intelligence
vim.keymap.set("n", "<leader>fs", pick("lsp_document_symbols"), { desc = "Document symbols" })
vim.keymap.set("n", "<leader>fS", pick("lsp_live_workspace_symbols"), { desc = "Workspace symbols" })
vim.keymap.set("n", "<leader>fd", pick("diagnostics_document"), { desc = "Document diagnostics" })
vim.keymap.set("n", "<leader>fD", pick("diagnostics_workspace"), { desc = "Workspace diagnostics" })
vim.keymap.set("n", "<leader>ft", pick("treesitter"), { desc = "Tree-sitter symbols" })

-- Git
vim.keymap.set("n", "<leader>gs", pick("git_status", project), { desc = "Git status" })
vim.keymap.set("n", "<leader>gl", pick("git_commits", project), { desc = "Git log" })
vim.keymap.set("n", "<leader>gL", pick("git_bcommits"), { desc = "Buffer Git log" })
vim.keymap.set("n", "<leader>gb", pick("git_branches", project), { desc = "Git branches" })
vim.keymap.set("n", "<leader>gh", pick("git_hunks", project), { desc = "Git hunks" })

-- Editor
vim.keymap.set("n", "<leader>fh", pick("helptags"), { desc = "Find help" })
vim.keymap.set("n", "<leader>fk", pick("keymaps"), { desc = "Find keymaps" })
vim.keymap.set("n", "<leader>fc", pick("commands"), { desc = "Find commands" })
vim.keymap.set("n", "<leader>fq", pick("quickfix"), { desc = "Find quickfix entries" })
vim.keymap.set("n", "<leader>fm", pick("marks"), { desc = "Find marks" })
vim.keymap.set("n", "<leader>fj", pick("jumps"), { desc = "Find jumps" })
vim.keymap.set("n", "<leader>fu", pick("undotree"), { desc = "Find undo history" })
vim.keymap.set("n", "<leader>fp", pick("builtin"), { desc = "Find pickers" })

vim.keymap.set("n", "<leader>fT", function()
  fzf().grep({
    cwd = vim.fs.root(0, ".git") or vim.fn.getcwd(),
    search = [[\b(TODO|FIXME|HACK|NOTE|XXX|BUG|PERF|WARN)\b]],
    no_esc = true,
    prompt = "Annotations> ",
  })
end, { desc = "Find TODOs and annotations" })

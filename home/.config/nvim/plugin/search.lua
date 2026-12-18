-- Replace on matching quickfix lines
vim.keymap.set("n", "<leader>sr", ":cdo s///gce<Left><Left><Left><Left><Left>", {
  desc = "Replace in quickfix lines",
})

-- Replace throughout matching files
vim.keymap.set("n", "<leader>sR", ":cfdo %s///gce<Left><Left><Left><Left><Left>", {
  desc = "Replace in quickfix files",
})

-- Filter quickfix entries
vim.keymap.set("n", "<leader>sf", ":Cfilter ", {
  desc = "Filter quickfix",
})

vim.keymap.set("n", "<leader>sF", ":Cfilter! ", {
  desc = "Exclude from quickfix",
})

-- Quickfix history
vim.keymap.set("n", "<leader>xo", "<cmd>colder<cr>", {
  desc = "Older quickfix list",
})

vim.keymap.set("n", "<leader>xn", "<cmd>cnewer<cr>", {
  desc = "Newer quickfix list",
})

-- Replace on location-list lines
vim.keymap.set("n", "<leader>slr", ":ldo s///gce<Left><Left><Left><Left><Left>", {
  desc = "Replace in location-list lines",
})

-- Replace throughout location-list files
vim.keymap.set("n", "<leader>slR", ":lfdo %s///gce<Left><Left><Left><Left><Left>", {
  desc = "Replace in location-list files",
})

-- Filter location-list entries
vim.keymap.set("n", "<leader>slf", ":Lfilter ", {
  desc = "Filter location list",
})

vim.keymap.set("n", "<leader>slF", ":Lfilter! ", {
  desc = "Exclude from location list",
})

-- Location-list history
vim.keymap.set("n", "<leader>xO", "<cmd>lolder<cr>", {
  desc = "Older location list",
})

vim.keymap.set("n", "<leader>xN", "<cmd>lnewer<cr>", {
  desc = "Newer location list",
})

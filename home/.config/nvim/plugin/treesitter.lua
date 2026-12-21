local ts = require("nvim-treesitter")
local parsers = {
  "bash",
  "c",
  "cpp",
  "java",
  "javadoc",
  "rust",
  "python",
  "go",
  "gomod",
  "gosum",
  "gowork",
  "cmake",
  "make",
  "meson",
  "groovy",
  "kotlin",
  "dockerfile",
  "json",
  "json5",
  "yaml",
  "toml",
  "xml",
  "markdown",
  "markdown_inline",
  "html",
  "css",
  "lua",
  "vim",
  "vimdoc",
  "query",
  "regex",
  "diff",
  "gitcommit",
  "gitignore",
  "git_config",
  "printf",
  "sql",
}

local function enable(buf)
  if vim.bo[buf].buftype ~= "" then
    return
  end
  local lang = vim.treesitter.language.get_lang(vim.bo[buf].filetype)
  if not lang or lang == "" or not pcall(vim.treesitter.start, buf, lang) then
    return
  end
  if vim.treesitter.query.get(lang, "folds") then
    for _, win in ipairs(vim.fn.win_findbuf(buf)) do
      vim.wo[win].foldmethod = "expr"
      vim.wo[win].foldexpr = "v:lua.vim.treesitter.foldexpr()"
    end
  end
end

local task, update_pending
local function sync_parsers(update)
  if task then
    update_pending = update_pending or update
    return task
  end
  task = update and ts.update(parsers) or ts.install(parsers)
  local current = task
  current:await(vim.schedule_wrap(function(err)
    task = nil
    if err then
      vim.notify("Tree-sitter parser setup failed: " .. tostring(err), vim.log.levels.ERROR)
    end
    for _, buf in ipairs(vim.api.nvim_list_bufs()) do
      if vim.api.nvim_buf_is_loaded(buf) then
        enable(buf)
      end
    end
    if update_pending then
      update_pending = nil
      sync_parsers(true)
    end
  end))
  return current
end

vim.api.nvim_create_user_command("InstallParsers", function(opts)
  local current = sync_parsers(false)
  if opts.bang then
    current:wait(300000)
  end
end, { bang = true, desc = "Install configured parsers (! waits for completion)" })

vim.api.nvim_create_autocmd("VimEnter", {
  once = true,
  callback = function()
    sync_parsers(false)
  end,
})

vim.api.nvim_create_autocmd("PackChanged", {
  callback = function(ev)
    if ev.data.spec.name == "nvim-treesitter" and ev.data.kind == "update" then
      sync_parsers(true)
    end
  end,
})

vim.api.nvim_create_autocmd("FileType", {
  callback = function(ev)
    enable(ev.buf)
  end,
})

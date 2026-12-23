---@type vim.lsp.Config
return {
  cmd = { "rust-analyzer" },
  filetypes = { "rust" },

  root_dir = function(bufnr, on_dir)
    local root = vim.fs.root(bufnr, {
      "Cargo.toml",
      "rust-project.json",
    })

    if not root then
      on_dir(vim.fs.root(bufnr, ".git"))
      return
    end

    if vim.fn.executable("cargo") ~= 1
      or not vim.uv.fs_stat(vim.fs.joinpath(root, "Cargo.toml"))
    then
      on_dir(root)
      return
    end

    vim.system({
      "cargo",
      "locate-project",
      "--workspace",
      "--message-format", "plain",
    }, {
      cwd = root,
      text = true,
    }, vim.schedule_wrap(function(result)
      if result.code == 0 and result.stdout then
        on_dir(vim.fs.dirname(vim.trim(result.stdout)) or root)
      else
        on_dir(root)
      end
    end))
  end,
}


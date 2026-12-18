local M = {}

local api = vim.api
local uv = vim.uv

local function warn(message)
  vim.notify(message, vim.log.levels.WARN)
end

local function reload(buf)
  if api.nvim_get_current_buf() == buf then
    api.nvim_feedkeys(vim.keycode("<Plug>(nvim-dir-reload)"), "m", false)
  end
end

local function directory(buf)
  return api.nvim_buf_get_name(buf)
end

local function entry(buf)
  local name = api.nvim_get_current_line():gsub("/$", "")

  if name == "" or name == "." or name == ".." then
    return
  end

  return vim.fs.joinpath(directory(buf), name)
end

local function valid_name(name)
  return name and name ~= "" and name ~= "." and name ~= ".." and not name:find("/", 1, true)
end

local function is_open(path)
  for _, buf in ipairs(api.nvim_list_bufs()) do
    local name = api.nvim_buf_get_name(buf)

    if name == path or vim.startswith(name, path .. "/") then
      return true
    end
  end

  return false
end

-- Filesystem operations

local function create(buf)
  local dir = directory(buf)

  vim.ui.input({ prompt = "Create (append / for directory): " }, function(input)
    if not input or input == "" then
      return
    end

    local is_dir = vim.endswith(input, "/")
    local name = input:gsub("/$", "")

    if not valid_name(name) then
      return warn("Invalid name")
    end

    local path = vim.fs.joinpath(dir, name)

    if uv.fs_lstat(path) then
      return warn("Entry already exists")
    end

    local ok, err

    if is_dir then
      ok, err = uv.fs_mkdir(path, 493) -- 0755
    else
      local fd
      fd, err = uv.fs_open(path, "wx", 420) -- 0644

      if fd then
        ok, err = uv.fs_close(fd)
      end
    end

    if not ok then
      return warn(err or "Creation failed")
    end

    reload(buf)
  end)
end

local function rename(buf)
  local path = entry(buf)
  if not path then
    return
  end

  vim.ui.input({
    prompt = "Rename: ",
    default = vim.fs.basename(path),
  }, function(name)
    if not valid_name(name) then
      return
    end

    local target = vim.fs.joinpath(directory(buf), name)

    if target == path then
      return
    end

    if uv.fs_lstat(target) then
      return warn("Destination already exists")
    end

    if is_open(path) then
      return warn("Close and wipe affected buffers before renaming")
    end

    local ok, err = uv.fs_rename(path, target)

    if not ok then
      return warn(err or "Rename failed")
    end

    reload(buf)
  end)
end

local function trash(buf)
  local path = entry(buf)
  if not path then
    return
  end

  if vim.fn.executable("trash") ~= 1 then
    return warn("The trash executable is not installed")
  end

  if is_open(path) then
    return warn("Close and wipe affected buffers before trashing")
  end

  if vim.fn.confirm("Move " .. vim.fs.basename(path) .. " to trash?", "&Yes\n&No", 2) ~= 1 then
    return
  end

  vim.system({ "trash", path }, { text = true }, function(result)
    vim.schedule(function()
      if result.code ~= 0 then
        return warn(result.stderr or "Trash failed")
      end

      reload(buf)
    end)
  end)
end

function M.setup()
  local group = api.nvim_create_augroup("Directory", { clear = true })

  -- Open parent directory from any buffer
  vim.keymap.set("n", "-", "<Plug>(nvim-dir-up)", {
    desc = "Open parent directory",
  })

  -- Open project directory
  vim.keymap.set("n", "<leader>e", function()
    local root = vim.fs.root(0, ".git") or vim.fn.getcwd()
    vim.cmd.edit(vim.fn.fnameescape(root))
  end, { desc = "Open project directory" })

  -- Hide dotfiles by default
  api.nvim_create_autocmd("User", {
    group = group,
    pattern = "DirReadPost",
    callback = function(event)
      if not vim.b[event.buf].directory_show_hidden then
        local lines = api.nvim_buf_get_lines(event.buf, 0, -1, false)

        lines = vim.tbl_filter(function(line)
          return line == ".." or line == "../" or not vim.startswith(line, ".")
        end, lines)

        api.nvim_buf_set_lines(event.buf, 0, -1, false, lines)
      end
    end,
  })

  -- Directory-local mappings
  api.nvim_create_autocmd("FileType", {
    group = group,
    pattern = "directory",
    callback = function(event)
      local buf = event.buf

      -- Only extend local filesystem listings
      if vim.fn.isdirectory(directory(buf)) ~= 1 then
        return
      end

      local function map(lhs, rhs, desc)
        vim.keymap.set("n", lhs, rhs, {
          buffer = buf,
          desc = desc,
        })
      end

      map(".", function()
        vim.b[buf].directory_show_hidden = not vim.b[buf].directory_show_hidden
        reload(buf)
      end, "Toggle hidden files")

      map("n", function()
        create(buf)
      end, "Create entry")

      map("r", function()
        rename(buf)
      end, "Rename entry")

      map("D", function()
        trash(buf)
      end, "Trash entry")

      map("y", function()
        local path = entry(buf)
        if path then
          vim.fn.setreg('"', path)
          vim.notify("Yanked " .. path)
        end
      end, "Yank absolute path")

      map("f", function()
        require("picker").fzf().files({ cwd = directory(buf) })
      end, "Find files in directory")

      map("g/", function()
        require("picker").fzf().live_grep({ cwd = directory(buf) })
      end, "Grep directory")

      map("q", "<cmd>bdelete<cr>", "Close directory browser")
    end,
  })
end

return M

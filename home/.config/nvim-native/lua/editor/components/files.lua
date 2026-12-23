local M = {}
local component = require("lib.component")
local icons = require("lib.icons")
local tree = require("lib.tree")

---@class ExplorerEntry
---@field path string
---@field kind string
---@field loading? boolean
---@field loaded? boolean

---Create a node for a directory entry.
---@param path string
---@param name string
---@param kind string
---@return TreeNode<ExplorerEntry>
local function entry(path, name, kind)
  local node = {
    label = icons.file(kind) .. " " .. vim.fn.strtrans(name),
    value = { path = path, kind = kind },
    children = {},
  }
  if kind == "directory" then
    node.expanded = false
  end
  return node
end

---Create a Files view rooted at the editing window's cwd.
---@param target fun(): integer?
---@return PanelComponent
function M.create(target)
  local source = assert(target(), "Files requires an editing window")
  local directory = vim.api.nvim_win_call(source, vim.fn.getcwd)
  local root = entry(directory, vim.fs.basename(directory) or directory, "directory")
  root.expanded = true
  local view = component.new()

  ---@type TreeRow<ExplorerEntry>[]
  local rows = {}
  local function render()
    rows = tree.render({ root })
    view:render(vim.tbl_map(function(row)
      return row.text .. (row.node.value.loading and " …" or "")
    end, rows))
  end

  ---@param node TreeNode<ExplorerEntry>
  local function scan(node)
    local value = node.value
    if value.loaded or value.loading then
      return
    end

    value.loading = true
    local request, start_error = vim.uv.fs_scandir(value.path, vim.schedule_wrap(function(err, handle)
      if not vim.api.nvim_buf_is_valid(view.bufnr) then
        return
      end

      value.loading = false
      if err or not handle then
        node.expanded = false
        vim.notify(err or "Could not read directory", vim.log.levels.WARN)
      else
        while true do
          local name, kind = vim.uv.fs_scandir_next(handle)
          if not name then
            break
          end
          node.children[#node.children + 1] = entry(vim.fs.joinpath(value.path, name), name, kind or "file")
        end
        table.sort(node.children, function(a, b)
          local a_directory = a.value.kind == "directory"
          local b_directory = b.value.kind == "directory"
          if a_directory ~= b_directory then
            return a_directory
          end
          return a.value.path < b.value.path
        end)
        value.loaded = true
      end
      render()
    end))
    if not request then
      value.loading = false
      node.expanded = false
      vim.notify(start_error or "Could not read directory", vim.log.levels.WARN)
    end
  end

  view:map("<CR>", function()
    local row = rows[vim.api.nvim_win_get_cursor(0)[1]]
    if not row then
      return
    end

    local node = row.node
    if node.value.kind == "directory" then
      node.expanded = not node.expanded
      if node.expanded then
        scan(node)
      end
      render()
      return
    end

    local source = target()
    if not source then
      vim.notify("Reopen Files from an editing window", vim.log.levels.INFO)
      return
    end

    vim.api.nvim_set_current_win(source)
    vim.cmd.edit({
      args = { node.value.path },
      magic = { file = false, bar = false },
    })
  end, "Open file or toggle directory")

  scan(root)
  render()
  return view
end

return M

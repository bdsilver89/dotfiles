local M = {}

---@class TreeNode<T>
---@field label string
---@field value T
---@field children TreeNode<T>[]
---@field expanded? boolean Explicit expansion state for a lazy branch

---@class TreeRow<T>
---@field text string
---@field node TreeNode<T>
---@field depth integer
---@field branch boolean

---Render a tree as rows with branch guides.
---@generic T
---@param nodes TreeNode<T>[]
---@return TreeRow<T>[]
function M.render(nodes)
  ---@type TreeRow<T>[]
  local rows = {}

  ---@param siblings TreeNode<T>[]
  ---@param prefix string
  ---@param depth integer
  local function append(siblings, prefix, depth)
    for index, node in ipairs(siblings) do
      local last = index == #siblings
      local guide = depth == 0 and "" or (last and "└─ " or "├─ ")
      local branch = node.expanded ~= nil or #node.children > 0
      local expanded = node.expanded ~= false
      rows[#rows + 1] = {
        text = prefix .. guide .. (branch and (expanded and "▾ " or "▸ ") or "  ") .. node.label,
        node = node,
        depth = depth,
        branch = branch,
      }

      if branch and expanded then
        local indent = depth == 0 and "  " or (last and "   " or "│  ")
        append(node.children, prefix .. indent, depth + 1)
      end
    end
  end

  append(nodes, "", 0)
  return rows
end

return M

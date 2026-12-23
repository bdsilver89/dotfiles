local M = {}
local component = require("lib.component")
local icons = require("lib.icons")
local tree = require("lib.tree")

---@alias CallDirection "incoming"|"outgoing"

local directions = {
  incoming = { title = "Incoming calls", method = "callHierarchy/incomingCalls", field = "from" },
  outgoing = { title = "Outgoing calls", method = "callHierarchy/outgoingCalls", field = "to" },
}

---@class CallEntry
---@field item lsp.CallHierarchyItem
---@field loaded? boolean
---@field loading? boolean

---@param item lsp.CallHierarchyItem
---@return TreeNode<CallEntry>
local function call_node(item)
  local kind = vim.lsp.protocol.SymbolKind[item.kind]
  return {
    label = icons.symbol(kind) .. " " .. vim.fn.strtrans(item.name),
    value = { item = item },
    children = {},
    expanded = false,
  }
end

---Create a call hierarchy view.
---@param target fun(): integer?
---@return PanelComponent
function M.create(target)
  local view = component.new()
  ---@type TreeNode<CallEntry>[]
  local roots = {}
  ---@type TreeRow<CallEntry>[]
  local rows = {}
  ---@type vim.lsp.Client?
  local client
  ---@type integer?
  local request_buf
  local generation = 0
  ---@type CallDirection
  local direction = "incoming"

  ---@param message? string
  local function render(message)
    rows = tree.render(roots)
    local lines = message and { message } or vim.tbl_map(function(row)
      return row.text .. (row.node.value.loading and " …" or "")
    end, rows)
    table.insert(lines, 1, directions[direction].title)
    view:render(lines)
  end

  ---@param node TreeNode<CallEntry>
  local function expand(node)
    local entry = node.value
    if entry.loaded or entry.loading or not client or not request_buf
      or not vim.api.nvim_buf_is_valid(request_buf)
    then
      return
    end

    local current = generation
    local request = directions[direction]
    entry.loading = true
    local sent = client:request(request.method, { item = entry.item }, function(err, result)
      if current ~= generation or not vim.api.nvim_buf_is_valid(view.bufnr) then
        return
      end

      entry.loading = false
      if err then
        node.expanded = false
        vim.notify(err.message or request.title .. " unavailable", vim.log.levels.WARN)
      else
        for _, call in ipairs(result or {}) do
          node.children[#node.children + 1] = call_node(call[request.field])
        end
        entry.loaded = true
        if #node.children == 0 then
          node.expanded = nil
          vim.notify("No " .. request.title:lower(), vim.log.levels.INFO)
        end
      end
      render()
    end, request_buf)
    if not sent then
      entry.loading = false
      node.expanded = false
      vim.notify("Could not request " .. request.title:lower(), vim.log.levels.WARN)
    end
  end

  ---@param items lsp.CallHierarchyItem[]
  local function set_roots(items)
    roots = vim.tbl_map(call_node, items)
    if #roots == 1 then
      roots[1].expanded = true
      expand(roots[1])
    end
    render(#roots == 0 and "No call hierarchy for this symbol" or nil)
  end

  local function refresh()
    generation = generation + 1
    local current = generation
    roots = {}

    local source = target()
    if not source then
      render("Open a source window to view calls")
      return
    end

    request_buf = vim.api.nvim_win_get_buf(source)
    client = vim.lsp.get_clients({
      bufnr = request_buf,
      method = "textDocument/prepareCallHierarchy",
    })[1]
    if not client then
      render("No call hierarchy provider")
      return
    end

    render("Loading call hierarchy…")
    local params = vim.lsp.util.make_position_params(source, client.offset_encoding)
    local sent = client:request("textDocument/prepareCallHierarchy", params, function(err, result)
      if current ~= generation or not vim.api.nvim_buf_is_valid(view.bufnr) then
        return
      end
      if err then
        render(err.message or "Call hierarchy unavailable")
        return
      end
      set_roots(result or {})
    end, request_buf)
    if not sent then
      render("Could not request call hierarchy")
    end
  end

  ---@return TreeRow<CallEntry>?
  local function selected_row()
    return rows[vim.api.nvim_win_get_cursor(0)[1] - 1]
  end

  ---@param next_direction CallDirection
  local function switch_direction(next_direction)
    local row = selected_row()
    direction = next_direction
    if row and request_buf and vim.api.nvim_buf_is_valid(request_buf) then
      generation = generation + 1
      set_roots({ row.node.value.item })
      vim.api.nvim_win_set_cursor(0, { 2, 0 })
    else
      refresh()
    end
  end

  view:map("i", function()
    switch_direction("incoming")
  end, "Show incoming calls for selected symbol")
  view:map("o", function()
    switch_direction("outgoing")
  end, "Show outgoing calls for selected symbol")

  view:map("za", function()
    local row = selected_row()
    if row and row.branch then
      row.node.expanded = not row.node.expanded
      if row.node.expanded then
        expand(row.node)
      end
      render()
    end
  end, "Expand or collapse calls")

  view:map("<CR>", function()
    local row = selected_row()
    local source = target()
    if row and source and client then
      local item = row.node.value.item
      vim.api.nvim_set_current_win(source)
      vim.lsp.util.show_document({
        uri = item.uri,
        range = item.selectionRange,
      }, client.offset_encoding, { focus = true, reuse_win = false })
    end
  end, "Jump to call symbol")

  view:map("r", refresh, "Refresh calls from the source cursor")
  refresh()
  return view
end

return M

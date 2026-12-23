local M = {}
local component = require("lib.component")
local icons = require("lib.icons")
local tree = require("lib.tree")
local highlight = vim.api.nvim_create_namespace("native_structure_cursor")

---@class OutlineLocation
---@field selection vim.Range
---@field scope vim.Range

---Keep the hierarchy and convert LSP positions to Neovim byte columns.
---@param symbols (lsp.DocumentSymbol|lsp.SymbolInformation)[]
---@param bufnr integer
---@param uri string
---@param encoding string
---@return TreeNode<OutlineLocation>[]
local function symbol_nodes(symbols, bufnr, uri, encoding)
  ---@type TreeNode<OutlineLocation>[]
  local nodes = {}

  for _, symbol in ipairs(symbols) do
    local range, scope, children
    if symbol.location then
      if symbol.location.uri == uri then
        range = symbol.location.range
      end
    else
      range = symbol.selectionRange
      scope = symbol.range
      children = symbol.children
    end

    if range then
      local kind = vim.lsp.protocol.SymbolKind[symbol.kind]
      nodes[#nodes + 1] = {
        label = icons.symbol(kind) .. " " .. symbol.name:gsub("[\r\n]+", " "),
        value = {
          selection = vim.range.lsp(bufnr, range, encoding),
          scope = vim.range.lsp(bufnr, scope or range, encoding),
        },
        children = children and symbol_nodes(children, bufnr, uri, encoding) or {},
      }
    end
  end

  return nodes
end

---Create a live document structure view.
---@param target fun(): integer?
---@param sidebar integer
---@return PanelComponent
function M.create(target, sidebar)
  local source = assert(target(), "Structure requires an editing window")
  local bufnr = vim.api.nvim_win_get_buf(source)
  local tabpage = vim.api.nvim_win_get_tabpage(sidebar)
  local view = component.new()
  local panel = view.bufnr

  ---@type TreeRow<OutlineLocation>[]
  local rows = {}
  local rendered_tick
  local generation = 0

  view.on_show = function(winid)
    vim.wo[winid].foldexpr = function()
      local row = rows[vim.v.lnum]
      if not row then
        return 0
      end
      return row.branch and (">" .. (row.depth + 1)) or row.depth
    end
    vim.wo[winid].foldtext = function()
      return (vim.fn.getline(vim.v.foldstart):gsub("▾", "▸", 1))
    end
    vim.wo[winid].foldmethod = "expr"
    vim.wo[winid].foldlevel = 99
    vim.wo[winid].foldenable = true
  end

  local function source_is_valid()
    return vim.api.nvim_win_is_valid(source)
      and vim.api.nvim_win_get_buf(source) == bufnr
  end

  local function highlight_symbol()
    vim.api.nvim_buf_clear_namespace(panel, highlight, 0, -1)
    if not source_is_valid() or rendered_tick ~= vim.api.nvim_buf_get_changedtick(bufnr) then
      return
    end

    local cursor = vim.api.nvim_win_get_cursor(source)
    local line, col = cursor[1] - 1, cursor[2]
    local selected, depth = nil, -1
    for index, row in ipairs(rows) do
      local scope = row.node.value.scope
      local after_start = line > scope.start_row or (line == scope.start_row and col >= scope.start_col)
      local before_end = line < scope.end_row or (line == scope.end_row and col < scope.end_col)
      if after_start and before_end and row.depth >= depth then
        selected, depth = index, row.depth
      end
    end

    if selected and vim.api.nvim_win_is_valid(sidebar)
      and vim.api.nvim_win_get_buf(sidebar) == panel
    then
      local folded = vim.api.nvim_win_call(sidebar, function()
        return vim.fn.foldclosed(selected)
      end)
      vim.api.nvim_buf_set_extmark(panel, highlight, (folded == -1 and selected or folded) - 1, 0, {
        line_hl_group = "CursorLine",
      })
    end
  end

  ---@param next_rows TreeRow<OutlineLocation>[]
  ---@param message? string
  local function display(next_rows, message)
    rows = next_rows
    local lines = message and { message } or vim.tbl_map(function(row)
      return row.text
    end, rows)

    if not vim.deep_equal(lines, vim.api.nvim_buf_get_lines(panel, 0, -1, false)) then
      view:render(lines)
    end
    highlight_symbol()
  end

  ---@param delay integer
  local function refresh(delay)
    generation = generation + 1
    local request = generation
    local requested_buf = bufnr
    vim.defer_fn(function()
      if request ~= generation or not vim.api.nvim_win_is_valid(sidebar) or not source_is_valid() then
        return
      end

      local client = vim.lsp.get_clients({
        bufnr = requested_buf,
        method = "textDocument/documentSymbol",
      })[1]
      if not client then
        display({}, "No document symbol provider")
        return
      end

      local tick = vim.api.nvim_buf_get_changedtick(requested_buf)
      local document = vim.lsp.util.make_text_document_params(requested_buf)
      local sent = client:request("textDocument/documentSymbol", { textDocument = document },
        function(err, result)
          if request ~= generation or not vim.api.nvim_win_is_valid(sidebar)
            or not source_is_valid() or tick ~= vim.api.nvim_buf_get_changedtick(requested_buf)
          then
            return
          end

          if err then
            display({}, err.message or "Document symbols unavailable")
            return
          end

          rendered_tick = tick
          local next_rows = tree.render(symbol_nodes(result or {}, requested_buf, document.uri, client.offset_encoding))
          display(next_rows, #next_rows == 0 and "No document symbols" or nil)
        end, requested_buf)
      if not sent then
        display({}, "Document symbols unavailable")
      end
    end, delay)
  end

  local group = vim.api.nvim_create_augroup("native_structure_" .. panel, { clear = true })
  vim.api.nvim_create_autocmd({ "BufEnter", "WinEnter" }, {
    group = group,
    callback = function()
      local winid = vim.api.nvim_get_current_win()
      local current = vim.api.nvim_get_current_buf()
      if vim.api.nvim_get_current_tabpage() ~= tabpage
        or winid == sidebar or vim.bo[current].buftype ~= ""
      then
        return
      end

      source = winid
      if current ~= bufnr then
        bufnr = current
        rendered_tick = nil
        display({}, "Loading document symbols…")
        refresh(0)
      else
        highlight_symbol()
      end
    end,
  })
  vim.api.nvim_create_autocmd({ "TextChanged", "TextChangedI", "LspAttach", "LspDetach" }, {
    group = group,
    callback = function(event)
      if event.buf == bufnr then
        highlight_symbol()
        refresh(120)
      end
    end,
  })
  vim.api.nvim_create_autocmd({ "CursorMoved", "CursorMovedI" }, {
    group = group,
    callback = function()
      if vim.api.nvim_get_current_win() == source then
        highlight_symbol()
      end
    end,
  })
  vim.api.nvim_create_autocmd("BufWipeout", {
    group = group,
    buffer = panel,
    once = true,
    callback = function()
      generation = generation + 1
      vim.api.nvim_del_augroup_by_id(group)
    end,
  })

  view:map("<CR>", function()
    local row = rows[vim.api.nvim_win_get_cursor(sidebar)[1]]
    if not row or not source_is_valid() or rendered_tick ~= vim.api.nvim_buf_get_changedtick(bufnr) then
      return
    end

    local selection = row.node.value.selection
    vim.api.nvim_set_current_win(source)
    vim.api.nvim_win_set_cursor(source, { selection.start_row + 1, selection.start_col })
    highlight_symbol()
  end, "Jump to symbol")

  view:map("r", function()
    refresh(0)
  end, "Refresh Structure")
  display({}, "Loading document symbols…")
  refresh(0)
  return view
end

return M

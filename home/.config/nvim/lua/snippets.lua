-- In process LSP server serving VSCode-style snippet files as completion items.
-- Expansion is handled by vim.lsp.completion via vim.snippet.
local M = {}

local dir = vim.fn.stdpath("config") .. "/snippets"
local cache = {}

local function as_list(value)
  if type(value) == "table" then
    return value
  end
  return { value }
end

local function load(name)
  if cache[name] then
    return cache[name]
  end

  local items = {}
  local path = ("%s/%s.json"):format(dir, name)
  local file = io.open(path)

  if file then
    local ok, data = pcall(vim.json.decode, file:read("*a"))
    file:close()

    if ok and type(data) == "table" then
      for title, snippet in pairs(data) do
        for _, prefix in ipairs(as_list(snippet.prefix or {})) do
          items[#items + 1] = {
            label = prefix,
            kind = vim.lsp.protocol.CompletionItemKind.Snippet,
            detail = snippet.description or title,
            insertText = table.concat(as_list(snippet.body or ""), "\n"),
            insertTextFormat = vim.lsp.protocol.InsertTextFormat.Snippet,
          }
        end
      end
    else
      vim.notify("Invalid snippet file: " .. path, vim.log.levels.WARN)
    end
  end
  cache[name] = items
  return items
end

local function items_for(bufnr)
  local items = vim.list_extend({}, load("global"))

  for _, ft in ipairs(vim.split(vim.bo[bufnr].filetype, ".", { plain = true })) do
    if ft ~= "" then
      vim.list_extend(items, load(ft))
    end
  end

  return items
end

function M.reload()
  cache = {}
end

vim.api.nvim_create_autocmd("BufWritePost", {
  group = vim.api.nvim_create_augroup("config_snippets", { clear = true }),
  pattern = (vim.uv.fs_realpath(dir) or dir) .. "/*.json",
  callback = M.reload,
})

function M.server(dispatchers)
  local closing = false

  return {
    request = function(method, params, callback)
      if method == "initialize" then
        callback(nil, {
          capabilities = { completionProvider = { resolveProvider = false } },
          serverInfo = { name = "snippets" },
        })
      elseif method == "textDocument/completion" then
        local bufnr = vim.uri.to_buf(params.textDocument.uri)
        callback(nil, { isIncomplete = false, items = items_for(bufnr) })
      elseif method == "shutdown" then
        callback(nil, nil)
      end
    end,
    notify = function(method)
      if method == "exit" then
        dispatchers.on_exit(0, 0)
      end
      return true
    end,
    is_closing = function()
      return closing
    end,
    terminate = function()
      closing = true
    end,
  }
end

return M

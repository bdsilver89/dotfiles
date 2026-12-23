local files = require("editor.components.files")
local buffers = require("editor.components.buffers")
local bookmarks = require("editor.components.bookmarks")
local structure = require("editor.components.structure")
local calls = require("editor.components.calls")
local changes = require("editor.components.changes")

local workspace = require("lib.panel").new("left", 32, {
  { id = "files", title = "Files", create = files.create },
  { id = "buffers", title = "Buffers", create = buffers.create },
  { id = "bookmarks", title = "Bookmarks", create = bookmarks.create },
})

local code = require("lib.panel").new("right", 36, {
  { id = "structure", title = "Structure", create = structure.create },
  { id = "calls", title = "Calls", create = calls.create },
  { id = "changes", title = "Changes", create = changes.create },
})

return {
  toggle_workspace = workspace.toggle,
  toggle_structure = function()
    code.toggle("structure")
  end,
  toggle_calls = function()
    code.toggle("calls")
  end,
  toggle_changes = function()
    code.toggle("changes")
  end,
}

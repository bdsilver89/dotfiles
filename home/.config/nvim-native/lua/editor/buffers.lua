local M = {}

---Toggle the Buffers view in the workspace panel.
function M.toggle()
  require("editor.panels").toggle_workspace("buffers")
end

return M

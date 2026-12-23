local M = {}

---Toggle the Files view in the workspace panel.
function M.toggle()
  require("editor.panels").toggle_workspace("files")
end

return M

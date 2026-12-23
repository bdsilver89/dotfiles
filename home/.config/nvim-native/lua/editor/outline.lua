local M = {}

---Toggle the Structure view in the right panel.
function M.toggle()
  require("editor.panels").toggle_structure()
end

return M

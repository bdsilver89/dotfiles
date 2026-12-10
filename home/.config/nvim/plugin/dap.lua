local dap = require("dap")
local widgets = require("dap.ui.widgets")

-- Signs
vim.fn.sign_define("DapBreakpoint", {
  text = "●",
  texthl = "DiagnosticError",
})

vim.fn.sign_define("DapBreakpointCondition", {
  text = "◆",
  texthl = "DiagnosticWarn",
})

vim.fn.sign_define("DapBreakpointRejected", {
  text = "×",
  texthl = "DiagnosticError",
})

vim.fn.sign_define("DapLogPoint", {
  text = "◆",
  texthl = "DiagnosticInfo",
})

vim.fn.sign_define("DapStopped", {
  text = "▶",
  texthl = "DiagnosticOk",
  linehl = "Visual",
})

-- Session management
vim.keymap.set("n", "<leader>dc", dap.continue, { desc = "Debug continue" })
vim.keymap.set("n", "<leader>dp", dap.pause, { desc = "Debug pause" })
vim.keymap.set("n", "<leader>dr", dap.restart, { desc = "Debug restart" })
vim.keymap.set("n", "<leader>dl", dap.run_last, { desc = "Debug last configuration" })
vim.keymap.set("n", "<leader>dt", dap.terminate, { desc = "Debug terminate" })
vim.keymap.set("n", "<leader>dd", dap.disconnect, { desc = "Debug disconnect" })

-- Stepping
vim.keymap.set("n", "<F5>", dap.continue, { desc = "Debug continue" })
vim.keymap.set("n", "<F10>", dap.step_over, { desc = "Debug step over" })
vim.keymap.set("n", "<F11>", dap.step_into, { desc = "Debug step into" })
vim.keymap.set("n", "<F12>", dap.step_out, { desc = "Debug step out" })

-- Breakpoints
vim.keymap.set("n", "<leader>db", dap.toggle_breakpoint, {
  desc = "Toggle breakpoint",
})

vim.keymap.set("n", "<leader>dB", function()
  vim.ui.input({ prompt = "Breakpoint condition: " }, function(condition)
    if condition and condition ~= "" then
      dap.set_breakpoint(condition)
    end
  end)
end, { desc = "Conditional breakpoint" })

vim.keymap.set("n", "<leader>dL", function()
  vim.ui.input({ prompt = "Log message: " }, function(message)
    if message and message ~= "" then
      dap.set_breakpoint(nil, nil, message)
    end
  end)
end, { desc = "Set logpoint" })

vim.keymap.set("n", "<leader>dC", dap.clear_breakpoints, {
  desc = "Clear breakpoints",
})

-- Inspection
vim.keymap.set({ "n", "x" }, "<leader>dh", widgets.hover, {
  desc = "Inspect expression",
})

vim.keymap.set("n", "<leader>ds", function()
  widgets.centered_float(widgets.scopes)
end, { desc = "Inspect scopes" })

vim.keymap.set("n", "<leader>df", function()
  widgets.centered_float(widgets.frames)
end, { desc = "Inspect stack frames" })

vim.keymap.set("n", "<leader>dq", function()
  dap.list_breakpoints()
  vim.cmd.copen()
end, { desc = "List breakpoints" })

vim.keymap.set("n", "<leader>de", function()
  dap.repl.toggle()
end, { desc = "Toggle debug REPL" })

-- C / C++ / Rust
dap.adapters.codelldb = {
  type = "executable",
  command = "codelldb",
}

dap.configurations.cpp = {
  {
    name = "Launch executable",
    type = "codelldb",
    request = "launch",
    program = function()
      local path = vim.fn.input("Executable: ", vim.fn.getcwd() .. "/", "file")

      return path ~= "" and path or dap.ABORT
    end,
    cwd = "${workspaceFolder}",
    stopOnEntry = false,
  },
  {
    name = "Attach to process",
    type = "codelldb",
    request = "attach",
    pid = require("dap.utils").pick_process,
    cwd = "${workspaceFolder}",
  },
}

dap.configurations.c = dap.configurations.cpp
dap.configurations.rust = dap.configurations.cpp

-- Go
dap.adapters.delve = {
  type = "server",
  port = "${port}",
  executable = {
    command = "dlv",
    args = { "dap", "-l", "127.0.0.1:${port}" },
  },
}

dap.configurations.go = {
  {
    name = "Debug package",
    type = "delve",
    request = "launch",
    mode = "debug",
    program = "${fileDirname}",
  },
  {
    name = "Debug tests",
    type = "delve",
    request = "launch",
    mode = "test",
    program = "${fileDirname}",
  },
  {
    name = "Attach to process",
    type = "delve",
    request = "attach",
    mode = "local",
    processId = require("dap.utils").pick_process,
  },
}

-- Python
dap.adapters.python = {
  type = "executable",
  command = "debugpy-adapter",
}

dap.adapters.debugpy = dap.adapters.python

dap.configurations.python = {
  {
    name = "Debug current file",
    type = "python",
    request = "launch",
    program = "${file}",
    cwd = "${workspaceFolder}",
    console = "integratedTerminal",
    pythonPath = function()
      local candidates = {
        vim.fn.getcwd() .. "/.venv/bin/python",
        vim.fn.getcwd() .. "/venv/bin/python",
      }

      if vim.env.VIRTUAL_ENV then
        table.insert(candidates, 1, vim.env.VIRTUAL_ENV .. "/bin/python")
      end

      for _, python in ipairs(candidates) do
        if vim.fn.executable(python) == 1 then
          return python
        end
      end

      return "python3"
    end,
  },
}

-- JavaScript / TypeScript
dap.adapters["pwa-node"] = {
  type = "server",
  host = "127.0.0.1",
  port = "${port}",
  executable = {
    command = "js-debug-adapter",
    args = { "${port}", "127.0.0.1" },
  },
}

dap.adapters["pwa-chrome"] = dap.adapters["pwa-node"]

local web_configs = {
  {
    name = "Attach to Node.js",
    type = "pwa-node",
    request = "attach",
    cwd = "${workspaceFolder}",
    port = 9229,
    sourceMaps = true,
    skipFiles = { "<node_internals>/**" },
  },
  {
    name = "Attach to Chrome",
    type = "pwa-chrome",
    request = "attach",
    port = 9222,
    webRoot = "${workspaceFolder}",
    sourceMaps = true,
  },
}

for _, ft in ipairs({
  "javascript",
  "javascriptreact",
  "typescript",
  "typescriptreact",
}) do
  dap.configurations[ft] = vim.deepcopy(web_configs)
end

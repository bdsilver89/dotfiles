local cmd = require("cmd")

function PLUGIN:PackageInstall(ctx)
  local args = {}
  for _, pkg in ipairs(ctx.packages) do
    if not pkg.name:match("^[%w-]+%.[%w-]+$") then
      error("invalid extension id: " .. pkg.name)
    end
    table.insert(args, "--install-extension " .. pkg.name)
  end
  local command = "code " .. table.concat(args, " ")
  if ctx.dry_run then
    print("would run " .. command)
  else
    cmd.exec(command)
  end
end

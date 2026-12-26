-- Opens the focused pane's project in a GUI editor on this Mac. Rex runs actions
-- here even when the session is on a remote host, so remote projects are opened
-- through each editor's own SSH support.

-- Rex host label -> SSH destination, for hosts that aren't added as ssh://…
-- and whose label isn't also an SSH alias.
local ssh_destinations = {}

local HOME = os.getenv("HOME")

local jetbrains = {
	{ id = "idea", title = "IntelliJ IDEA", code = "IU" },
	{ id = "clion", title = "CLion", code = "CL" },
	{ id = "goland", title = "GoLand", code = "GO" },
	{ id = "pycharm", title = "PyCharm", code = "PY" },
	{ id = "rustrover", title = "RustRover", code = "RR" },
	{ id = "webstorm", title = "WebStorm", code = "WS" },
}

local function fail(message)
	error(message, 0)
end

-- Editor CLIs hand their environment to the project instead of loading the
-- shell's, so commands get the login shell's PATH, mise tools included.
local login_path

local function path()
	if not login_path then
		local r = rex.exec({ os.getenv("SHELL") or "/bin/sh", "-l", "-c", 'printf %s "$PATH"' }, { timeout = 15 })
		login_path = (r and r.ok and r.stdout ~= "") and r.stdout or os.getenv("PATH") or "/usr/bin:/bin"
	end
	return login_path
end

local function run(argv)
	local r, err = rex.exec(argv, { env = { PATH = path() }, timeout = 15 })
	if not r then
		fail(err)
	end
	if not r.ok then
		fail(r.stderr ~= "" and r.stderr or (argv[1] .. " exited with status " .. r.code))
	end
	return r.stdout
end

local function encode(s, keep)
	return (s:gsub("[^%w%-%._~" .. (keep or "") .. "]", function(c)
		return ("%%%02X"):format(c:byte())
	end))
end

local function decode(s)
	return (s:gsub("%%(%x%x)", function(hex)
		return string.char(tonumber(hex, 16))
	end))
end

local function parse_destination(s)
	local rest = s:gsub("^ssh://", ""):gsub("/.*$", "")
	local user, address = rest:match("^(.*)@([^@]+)$")
	address = address or rest
	local host, port = address:match("^(%[.-%]):?(%d*)$")
	if not host then
		host, port = address:match("^([^:]+):(%d+)$")
	end
	return { user = user, host = host or address, port = port ~= "" and port or nil }
end

local function authority(ssh)
	return (ssh.user and ssh.user .. "@" or "") .. ssh.host .. (ssh.port and ":" .. ssh.port or "")
end

-- The destination of a running `ssh`, read from its command line.
local function ssh_from_process(pid)
	local words = {}
	for word in run({ "/bin/ps", "-ww", "-o", "args=", "-p", tostring(pid) }):gmatch("%S+") do
		words[#words + 1] = word
	end
	local user, port
	local i = 2
	while words[i] do
		local word = words[i]
		if word == "--" then
			i = i + 1
			break
		end
		if word:sub(1, 1) ~= "-" then
			break
		end
		for j = 2, #word do
			local flag = word:sub(j, j)
			if ("BbcDEeFIiJLlmOoPpQRSWw"):find(flag, 1, true) then
				local value = word:sub(j + 1)
				if value == "" then
					i = i + 1
					value = words[i]
				end
				if flag == "l" then
					user = value
				end
				if flag == "p" then
					port = value
				end
				break
			end
		end
		i = i + 1
	end
	if not words[i] then
		fail("Couldn't tell which host this ssh is connected to")
	end
	local ssh = parse_destination(words[i])
	ssh.user = ssh.user or user
	ssh.port = ssh.port or port
	return ssh
end

local function ssh_from_host(label)
	if ssh_destinations[label] then
		return parse_destination(ssh_destinations[label])
	end
	local rex_bin = HOME
		.. "/Library/Application Support/com.superlogical.rex/RexServer/Versions/Current/Rex Server.app/Contents/MacOS/rex"
	local hosts = rex.json.decode(run({ rex_bin, "hosts", "--json" }))
	for _, host in ipairs(hosts.hosts or {}) do
		if host.label == label then
			local endpoints = host.endpoints or { host.endpoint }
			for _, endpoint in ipairs(endpoints) do
				if type(endpoint) == "string" and endpoint:match("^ssh://") then
					return parse_destination(endpoint)
				end
			end
		end
	end
	return parse_destination(label)
end

local function terminal(method, args)
	local result, err = rex.block.call("com.superlogical.terminal", method, args or {})
	if not result then
		fail(err)
	end
	return result
end

-- The nearest parent with a .git (a file in worktrees), or cwd itself.
local function project_root(cwd)
	local dir = cwd
	while dir ~= "" do
		local listing = terminal("list_dir", { path = dir, prefix = ".git", files = true })
		for _, entry in ipairs(listing.entries or {}) do
			if entry.name == ".git" then
				return dir
			end
		end
		dir = dir:match("^(.*)/[^/]*$") or ""
	end
	return cwd
end

local function locate(ctx)
	local foreground = terminal("process").foreground
	if not foreground then
		fail("Couldn't find the pane's foreground process")
	end

	if not ctx.server and foreground.name == "ssh" then
		local reported = terminal("pwd")
		if not reported.pwd or not reported.owner or reported.owner.pid ~= foreground.pid then
			fail("The remote shell doesn't report its directory (needs these dotfiles)")
		end
		local path = decode((reported.pwd:gsub("^file://[^/]*", "")))
		return { path = path, ssh = ssh_from_process(foreground.pid) }
	end

	if not foreground.cwd then
		fail("Couldn't read the pane's directory")
	end
	return {
		path = project_root(foreground.cwd),
		ssh = ctx.server and ssh_from_host(ctx.server),
	}
end

local function app_path(name)
	for _, dir in ipairs({ HOME .. "/Applications/", "/Applications/" }) do
		local path = dir .. name .. ".app"
		local f = io.open(path .. "/Contents/Info.plist")
		if f then
			f:close()
			return path
		end
	end
end

local editors = {
	{
		id = "vscode",
		title = "VS Code",
		open = function(project)
			if project.ssh then
				run({ "code", "--remote", "ssh-remote+" .. authority(project.ssh), project.path })
			else
				run({ "code", project.path })
			end
		end,
	},
	{
		id = "zed",
		title = "Zed",
		open = function(project)
			if project.ssh then
				run({ "zed", "ssh://" .. authority(project.ssh) .. encode(project.path, "/") })
			else
				run({ "zed", project.path })
			end
		end,
	},
}

for _, ide in ipairs(jetbrains) do
	local app = app_path(ide.title)
	if app then
		editors[#editors + 1] = {
			id = ide.id,
			title = ide.title,
			open = function(project)
				if not project.ssh then
					run({ "/usr/bin/open", "-na", app, "--args", project.path })
					return
				end
				-- Toolbox takes a real hostname, user and port, so resolve SSH aliases.
				local argv = { "/usr/bin/ssh", "-G" }
				if project.ssh.user then
					argv[#argv + 1] = "-l" .. project.ssh.user
				end
				if project.ssh.port then
					argv[#argv + 1] = "-p" .. project.ssh.port
				end
				argv[#argv + 1] = "--"
				argv[#argv + 1] = project.ssh.host
				local config = "\n" .. run(argv)
				run({
					"/usr/bin/open",
					("jetbrains://gateway/ssh/environment?h=%s&u=%s&p=%s&launchIde=true&ideHint=%s&projectHint=%s"):format(
						encode(config:match("\nhostname (%S+)")),
						encode(config:match("\nuser (%S+)")),
						config:match("\nport (%d+)"),
						ide.code,
						encode(project.path, "/")
					),
				})
			end,
		}
	end
end

rex.action({
	name = "open_editor",
	title = "Open Project in Editor…",
	keywords = "vscode code zed jetbrains intellij clion goland pycharm rustrover ide",
	args = { editor = "string?" },
	run = function(ctx, args)
		local project = locate(ctx)
		local choice = args.editor
		if not choice then
			local items = {}
			for _, editor in ipairs(editors) do
				items[#items + 1] = { id = editor.id, title = editor.title, icon = "code" }
			end
			local where = project.ssh and authority(project.ssh) .. ":" or ""
			choice = rex.ui.pick({ title = "Open " .. where .. project.path, items = items })
			if not choice then
				return
			end
		end
		for _, editor in ipairs(editors) do
			if editor.id == choice then
				editor.open(project)
				return
			end
		end
		fail("No editor named " .. choice)
	end,
})

---@class ProcessOptions
---@field name string Unique job name
---@field cmd string[] Executable and arguments
---@field cwd? string Working directory
---@field system? vim.SystemOpts Additional process options
---@field on_exit? fun(result: vim.SystemCompleted, job: ProcessJob)
---@field on_error? fun(err: any, job: ProcessJob)

---@class ProcessJob
---@field name string
---@field cmd string[]
---@field cwd string
---@field started integer Start time in nanoseconds
---@field elapsed_ms? integer Elapsed time in milliseconds
---@field task vim.async.Task<vim.SystemCompleted>

local M = {}

---@type table<string, ProcessJob>
local jobs = {}

---Check whether a named job is active.
---@param name string
---@return boolean
function M.running(name)
	return jobs[name] ~= nil
end

---Return the names of active jobs.
---@return string[]
function M.active()
	local names = vim.tbl_keys(jobs)
	table.sort(names)
	return names
end

---Cancel a named job.
---@param name string
---@return boolean stopped
function M.stop(name)
	local job = jobs[name]
	if not job then
		return false
	end

	jobs[name] = nil
	job.task:close()

	return true
end

---Cancel all active jobs.
function M.stop_all()
	for _, name in ipairs(M.active()) do
		M.stop(name)
	end
end

---Run an external command asynchronously.
---Replaces any existing job with the same name.
---@param opts ProcessOptions
---@return ProcessJob
function M.run(opts)
	local name = assert(opts.name, "Process requires a name")
	local cmd = assert(opts.cmd, "Process requires a command")

	-- replace existing job with the same name
	M.stop(name)

	local cwd = opts.system and opts.system.cwd or opts.cwd or vim.fn.getcwd()

	---@type vim.SystemOpts
	local system_opts = vim.tbl_extend("force", {
		cwd = opts.cwd or vim.fn.getcwd(),
		text = true,
	}, opts.system or {})

	local started = vim.uv.hrtime()

	local task = vim.async.run(function()
		---@type vim.SystemCompleted
		local result = vim.async.await(3, vim.system, cmd, system_opts)
		return result
	end)

	---@type ProcessJob
	local job = {
		name = name,
		cmd = cmd,
		cwd = cwd,
		started = started,
		task = task,
	}

	jobs[name] = job

	task:on_complete(function(err, result)
		job.elapsed_ms = math.floor((vim.uv.hrtime() - job.started) / 1e6)

		vim.schedule(function()
			if jobs[name] ~= job then
				return
			end

			jobs[name] = nil

			if err ~= nil then
				if opts.on_error then
					opts.on_error(err, job)
				else
					vim.notify(("%s: %s"):format(name, tostring(err)), vim.log.levels.ERROR)
				end
				return
			end

			if opts.on_exit then
				opts.on_exit(result, job)
			end
		end)
	end)

	return job
end

return M

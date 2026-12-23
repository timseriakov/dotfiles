---@diagnostic disable: undefined-global
local guard = {}

guard.bundleName = "Dayflow"
guard.idleThresholdSeconds = 300
guard.checkIntervalSeconds = 5
guard.markerPath = "/tmp/dayflow-idle-guard-paused"
guard.timer = nil
guard.idleHandled = false
guard.busy = false
guard.lastError = nil

local function logInfo(message)
	print(string.format("[dayflow-idle-guard] %s", message))
end

local function getDayflow()
	return hs.application.get(guard.bundleName)
end

local function statusItem(app)
	local ax = hs.axuielement.applicationElement(app)
	local extras = ax and ax:attributeValue("AXExtrasMenuBar")
	local items = extras and extras:attributeValue("AXChildren") or {}
	return items[1]
end

local function findElement(node, predicate)
	if not node then
		return nil
	end
	if predicate(node) then
		return node
	end
	for _, child in ipairs(node:attributeValue("AXChildren") or {}) do
		local match = findElement(child, predicate)
		if match then
			return match
		end
	end
end

local function openStatusMenu(app)
	local item = statusItem(app)
	if not item then
		return nil
	end
	item:performAction("AXShowMenu")
	hs.timer.usleep(300000)
	local menu = (item:attributeValue("AXChildren") or {})[1]
	return menu
end

local function closeStatusMenu(menu)
	if menu then
		menu:performAction("AXCancel")
	end
end

local function readMarker()
	local file = io.open(guard.markerPath, "r")
	if not file then
		return nil
	end
	local contents = file:read("*a")
	file:close()
	return tonumber(contents)
end

local function writeMarker(pid)
	local file = io.open(guard.markerPath, "w")
	if file then
		file:write(tostring(pid))
		file:close()
	end
end

local function clearMarker()
	os.remove(guard.markerPath)
end

function guard.pauseForIdle()
	local app = getDayflow()
	if not app then
		return false
	end
	local menu = openStatusMenu(app)
	if not menu then
		return false
	end
	local button = findElement(menu, function(node)
		return node:attributeValue("AXRole") == "AXButton"
			and node:attributeValue("AXDescription") == "Until I Resume"
	end)
	if not button then
		closeStatusMenu(menu)
		return false
	end
	local result = button:performAction("AXPress")
	if not result then
		closeStatusMenu(menu)
		return false
	end
	writeMarker(app:pid())
	logInfo("paused Dayflow after " .. tostring(guard.idleThresholdSeconds) .. "s idle")
	return true
end

function guard.resumeFromIdle()
	local markerPid = readMarker()
	if not markerPid then
		return false
	end
	local app = getDayflow()
	if not app or app:pid() ~= markerPid then
		clearMarker()
		return false
	end
	local menu = openStatusMenu(app)
	if not menu then
		return false
	end
	local resume = findElement(menu, function(node)
		return node:attributeValue("AXRole") == "AXMenuItem"
			and node:attributeValue("AXTitle") == "Resume Dayflow"
	end)
	if not resume then
		local pauseButton = findElement(menu, function(node)
			return node:attributeValue("AXRole") == "AXButton"
				and node:attributeValue("AXDescription") == "Until I Resume"
		end)
		closeStatusMenu(menu)
		if pauseButton then
			clearMarker()
		end
		return false
	end
	local result = resume:performAction("AXPress")
	if not result then
		closeStatusMenu(menu)
		return false
	end
	clearMarker()
	logInfo("resumed Dayflow after returning")
	return true
end

function guard.tick()
	if guard.busy then
		return
	end
	guard.busy = true
	local ok, err = pcall(function()
		local idle = hs.host.idleTime()
		if idle < guard.idleThresholdSeconds then
			guard.idleHandled = false
			if readMarker() then
				guard.resumeFromIdle()
			end
			return
		end
		if guard.idleHandled or readMarker() then
			return
		end
		guard.idleHandled = true
		guard.pauseForIdle()
	end)
	guard.busy = false
	if not ok then
		guard.lastError = tostring(err)
		logInfo("error: " .. guard.lastError)
	end
end

function guard.status()
	return {
		running = guard.timer ~= nil,
		idle = hs.host.idleTime(),
		threshold = guard.idleThresholdSeconds,
		markerPid = readMarker(),
		lastError = guard.lastError,
	}
end

function guard.start()
	if guard.timer then
		guard.timer:stop()
	end
	guard.idleHandled = false
	guard.timer = hs.timer.doEvery(guard.checkIntervalSeconds, guard.tick)
	guard.tick()
	logInfo(string.format("watching (idle threshold %ds)", guard.idleThresholdSeconds))
	return guard
end

function guard.stop()
	if guard.timer then
		guard.timer:stop()
	end
	guard.timer = nil
end

return guard

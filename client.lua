
local lastReaction = {}
local reactionCooldown = 5000 
local dispatchedActions = {} 
local nearbyNPCs = {}
local Debug = false
local tickInterval = 250 
local lastTick = 0

Config = {
    Actions = {
        shooting = {panic=3},
        weapon = {panic=2},
        melee = {panic=3},
        car_theft = {panic=2},
        fire = {panic=3},
        drunk = {panic=2}
    }
}


local testPed = nil

function LoadModelHash(hash)
    if not IsModelInCdimage(hash) then return false end
    RequestModel(hash)
    local time = GetGameTimer()
    while not HasModelLoaded(hash) and GetGameTimer() - time < 5000 do Wait(10) end
    return HasModelLoaded(hash)
end

RegisterCommand("spawnpedtest", function()
    if testPed and DoesEntityExist(testPed) then print("[NPC-REACT] TestPed already exists") return end
    local model = GetHashKey("a_m_m_business_01")
    if not LoadModelHash(model) then print("[NPC-REACT] Model load failed") return end
    local pcoords = GetEntityCoords(PlayerPedId())
    testPed = CreatePed(4, model, pcoords.x + 2.0, pcoords.y, pcoords.z, 0.0, true, true)
    SetBlockPermanentEvents(testPed, true)
    SetEntityAsMissionEntity(testPed, true, true)
    print("[NPC-REACT] TestPed spawned:", tostring(testPed))
end)

RegisterCommand("removepedtest", function()
    if testPed and DoesEntityExist(testPed) then
        DeleteEntity(testPed)
        print("[NPC-REACT] TestPed removed")
        testPed = nil
    else
        print("[NPC-REACT] Kein TestPed vorhanden")
    end
end)

RegisterCommand("npcdbg", function()
    Debug = not Debug
    print("[NPC-REACT] Debug ->", tostring(Debug))
end)


RegisterCommand("forceresp", function(source, args)
    local action = args[1] or "shooting"
    print("[NPC-REACT] force response action:", action)
    for _, data in ipairs(nearbyNPCs) do
        NPCReact(data.ped, action)
    end
end)

RegisterCommand("testshoot", function()
    print("[NPC-REACT] testshoot command ausgelöst")
    for _, data in ipairs(nearbyNPCs) do
        NPCReact(data.ped, "shooting")
    end
end)

function EnumeratePeds()
    return coroutine.wrap(function()
        local handle, ped = FindFirstPed()
        local success
        repeat
            coroutine.yield(ped)
            success, ped = FindNextPed(handle)
        until not success
        EndFindPed(handle)
    end)
end


function UpdateNearbyNPCs(radius)
    local playerPed = PlayerPedId()
    if not DoesEntityExist(playerPed) then return end
    local playerCoords = GetEntityCoords(playerPed)
    nearbyNPCs = {}

    for ped in EnumeratePeds() do
        if ped ~= playerPed and DoesEntityExist(ped) and not IsPedAPlayer(ped) then
            local pedCoords = GetEntityCoords(ped)
            local dist = #(playerCoords - pedCoords)
            if dist <= radius and HasEntityClearLosToEntity(ped, playerPed, 17) then
                table.insert(nearbyNPCs, {ped=ped, dist=dist})
            end
        end
    end

    if Debug then print("[NPC-REACT] Nearby NPCs updated:", #nearbyNPCs) end
end


function PlayerHasWeapon()
    local ped = PlayerPedId()
    local hasWeapon = false
    local weaponHash = 0
    local ret, w = GetCurrentPedWeapon(ped, true)
    if ret and w and w ~= 0 and w ~= GetHashKey("WEAPON_UNARMED") then
        hasWeapon = true
        weaponHash = w
    end
    return hasWeapon, weaponHash
end


function NPCReact(ped, actionName)
    if not DoesEntityExist(ped) then return end
    local playerPed = PlayerPedId()
    local pedId = tostring(ped)

    -- Cooldown pro NPC
    if lastReaction[pedId] and (GetGameTimer() - lastReaction[pedId] < reactionCooldown) then
        if Debug then print("[NPC-REACT] ped", pedId, "on reaction cooldown") end
        return
    else
        lastReaction[pedId] = GetGameTimer()
    end

    CreateThread(function()
        RequestAnimDict("cellphone@")
        while not HasAnimDictLoaded("cellphone@") do Wait(10) end
        local animTime = 2000 -- 2 Sec handy anim änderbar!
        TaskPlayAnim(ped, "cellphone@", "cellphone_text_in", 8.0, -8.0, animTime, 49, 0, false, false, false)
        if Debug then print("[NPC-REACT] ped", pedId, "geht ans Handy") end

        Wait(animTime)

        if not dispatchedActions[actionName] then
            dispatchedActions[actionName] = true
            if exports['ps-dispatch'] then
                if actionName == "shooting" then
                    exports['ps-dispatch']:Shooting()
                elseif actionName == "weapon" then
                    exports['ps-dispatch']:SuspiciousActivity()
                elseif actionName == "melee" then
                    exports['ps-dispatch']:Fight()
                elseif actionName == "car_theft" then
                    local veh = GetVehiclePedIsIn(playerPed, false)
                    if veh and veh ~= 0 then
                        exports['ps-dispatch']:VehicleTheft(veh)
                    end
                elseif actionName == "fire" then
                    exports['ps-dispatch']:Explosion()
                elseif actionName == "drunk" then
                    exports['ps-dispatch']:SuspiciousActivity()
                end
                if Debug then print("[NPC-REACT] Dispatch global für", actionName, "ausgelöst") end
            else
                if Debug then print("[NPC-REACT] ps-dispatch nicht verfügbar") end
            end
        else
            if Debug then print("[NPC-REACT] Dispatch für", actionName, "bereits gesendet") end
        end
        TaskReactAndFleePed(ped, playerPed)
        if Debug then print("[NPC-REACT] ped", pedId, "er haut ab") end
    end)
end

CreateThread(function()
    while true do
        local now = GetGameTimer()
        if now - lastTick >= tickInterval then
            lastTick = now

            UpdateNearbyNPCs(40.0)

            local playerPed = PlayerPedId()
            if not DoesEntityExist(playerPed) then goto cont end

            local isAiming = IsPlayerFreeAiming(PlayerId())
            local isShooting = IsPedShooting(playerPed)
            local isDriveby = IsPedDoingDriveby(playerPed)
            local isControlFire = IsControlPressed(0, 24) or IsControlJustPressed(0, 24)
            local hasWeapon, weaponHash = PlayerHasWeapon()
            local inVehicle = IsPedInAnyVehicle(playerPed, false)
            local vehicle = GetVehiclePedIsIn(playerPed)
            local vehicleStolen = false
            if inVehicle and vehicle and vehicle ~= 0 and IsVehicleDriveable(vehicle, false) then
                if IsVehicleStolen then
                    vehicleStolen = IsVehicleStolen(vehicle)
                end
            end

            local action = nil
            if isShooting or isDriveby or isControlFire then
                action = "shooting"
            elseif hasWeapon then
                action = "weapon"
            elseif IsPedInMeleeCombat(playerPed) then
                action = "melee"
            elseif inVehicle and vehicleStolen then
                action = "car_theft"
            elseif GetEntityHealth(playerPed) < 120 then
                action = "drunk"
            elseif IsEntityOnFire(playerPed) then
                action = "fire"
            end

            if action and #nearbyNPCs > 0 then
                if Debug then print("[NPC-REACT] Aktion erkannt:", action) end
                for _, data in ipairs(nearbyNPCs) do
                    NPCReact(data.ped, action)
                end
            end
        end
        ::cont::
        Wait(5)
    end
end)

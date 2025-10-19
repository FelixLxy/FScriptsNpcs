Config = {}

Config.NPCTypes = {
    ["tourist"] = {panic = 0.8, friendliness = 0.2},
    ["shopkeeper"] = {panic = 0.6, friendliness = 0.3},
    ["gangster"] = {panic = 0.3, friendliness = 0.1},
    ["police"] = {panic = 0.1, friendliness = 0.5},
}

Config.Actions = {
    weapon = {severity = 2, panic = 0.8},
    shooting = {severity = 3, panic = 1.0},
    melee = {severity = 1, panic = 0.7},
    car_theft = {severity = 3, panic = 0.9},
    drunk = {severity = 1, panic = 0.6},
    fire = {severity = 3, panic = 1.0},
    greet = {severity = 0, panic = 0.0, friendly = true},
    help = {severity = 0, panic = 0.0, friendly = true},
    dance = {severity = 0, panic = 0.2, funny = true},
}

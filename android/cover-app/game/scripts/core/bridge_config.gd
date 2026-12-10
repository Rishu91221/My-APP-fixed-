class_name BridgeConfig
extends RefCounted
# Shared access to the Android host. Every game uses these two calls, so the
# host protocol lives in one place.

# Returns the config the host sets before the game starts: gameId, skinKey, skinColor, sfx.
# Returns an empty dictionary in the editor, where there is no host.
static func load() -> Dictionary:
	if not Engine.has_singleton("MyAppBridge"):
		return {}
	var raw = Engine.get_singleton("MyAppBridge").getConfig()
	var parsed = JSON.parse_string(str(raw))
	return parsed if typeof(parsed) == TYPE_DICTIONARY else {}


# Sends a finished run to the host. The host saves it and checks achievements and missions.
static func report(result: Dictionary) -> void:
	if Engine.has_singleton("MyAppBridge"):
		Engine.get_singleton("MyAppBridge").reportResult(JSON.stringify(result))


# Builds the standard result every game sends. Keys the game does not use stay 0.
# The host reads all of these keys, so every game must send the same set.
static func result(score: int, skin: String, distance: int = 0, coins: int = 0,
		duration: float = 0.0, avg_fps: float = 0.0, jumps: int = 0,
		slides: int = 0, shield_saves: int = 0) -> Dictionary:
	return {
		"score": score,
		"distance": distance,
		"coins": coins,
		"duration": snappedf(duration, 0.1),
		"avgFps": snappedf(avg_fps, 0.1),
		"jumps": jumps,
		"slides": slides,
		"shieldSaves": shield_saves,
		"skin": skin,
	}

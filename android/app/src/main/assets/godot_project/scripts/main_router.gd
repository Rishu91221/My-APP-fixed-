extends Node
# Entry scene. Reads the game id from the host and loads that game's scene.
# The host sets gameId for each launch, so one Godot build serves every game.
# To add a game: add its scene here and its descriptor in GameRegistry.kt.

const GAMES := {
	"rush": "res://scenes/games/runner.tscn",
	"reflex": "res://scenes/games/reflex.tscn",
	"car_racing": "res://scenes/games/car_racing.tscn",
	"puzzle": "res://scenes/games/puzzle.tscn",
	"chess": "res://scenes/games/chess.tscn",
	"memory": "res://scenes/games/memory.tscn",
}


func _ready() -> void:
	var cfg := BridgeConfig.load()
	var game_id := str(cfg.get("gameId", "rush"))
	var path: String = GAMES.get(game_id, GAMES["rush"])
	# Deferred, so the scene change happens after this scene finishes setting up.
	get_tree().call_deferred("change_scene_to_file", path)

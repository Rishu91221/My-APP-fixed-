extends SceneTree
# Plays one random Puzzle game with the game's own rules and writes the replay to
# res://tests/fixtures/puzzle_replay.json. server/test/fixtures holds a copy, and the server
# test checks that its replay gives the same score. Run once after changing the rules:
#   godot --headless --path game --script res://tests/make_puzzle_fixture.gd
const SEED := 987654
const DIRS := {"L": Vector2i(-1, 0), "R": Vector2i(1, 0), "U": Vector2i(0, -1), "D": Vector2i(0, 1)}


func _initialize() -> void:
	var rules := PuzzleRules.new()
	rules.seed_with(SEED)
	var board := PuzzleRules.empty_board()
	rules.spawn(board)
	rules.spawn(board)
	var picker := RandomNumberGenerator.new()
	picker.seed = 42
	var moves := ""
	var score := 0
	while PuzzleRules.any_move_possible(board):
		var options: Array = []
		for letter in ["L", "R", "U", "D"]:
			var res: Dictionary = PuzzleRules.slide(board, DIRS[letter])
			if res["moved"]:
				options.append([letter, res])
		if options.is_empty():
			break
		var pick: Array = options[picker.randi() % options.size()]
		var chosen: Dictionary = pick[1]
		board = chosen["board"]
		score += int(chosen["gained"])
		moves += pick[0]
		rules.spawn(board)
	var fixture := {"seed": SEED, "moves": moves, "score": score}
	var f := FileAccess.open("res://tests/fixtures/puzzle_replay.json", FileAccess.WRITE)
	f.store_string(JSON.stringify(fixture, "  "))
	f.close()
	print("wrote fixture: %d moves, score %d" % [moves.length(), score])
	quit(0)

extends SceneTree
# Headless tests for the game logic. Run from the project root:
#   godot --headless --path game --script res://tests/run_tests.gd
# Exit code 0 means every check passed.

const SCENES := [
	"res://scenes/games/runner.tscn",
	"res://scenes/games/reflex.tscn",
	"res://scenes/games/car_racing.tscn",
	"res://scenes/games/puzzle.tscn",
	"res://scenes/games/memory.tscn",
	"res://scenes/games/chess.tscn",
]

var passes := 0
var failures := 0


func _initialize() -> void:
	await _run_all()
	print("\n%d passed, %d failed" % [passes, failures])
	quit(1 if failures > 0 else 0)


func check(cond: bool, label: String) -> void:
	if cond:
		passes += 1
	else:
		failures += 1
		print("FAIL: " + label)


func _run_all() -> void:
	test_puzzle_generator()
	test_puzzle_fixture_replays()
	test_chess_perft()
	test_chess_insufficient_material()
	test_chess_promotion_choices()
	test_chess_mate_in_one()
	await test_chess_search_budget()
	await test_chess_scene_undo_and_resign()
	await test_chess_promotion_chooser()
	await test_all_scenes_run()


# ---------- Puzzle ----------

func test_puzzle_generator() -> void:
	# First five outputs for seed 12345. puzzle.js prints the same values.
	var rules := PuzzleRules.new()
	rules.seed_with(12345)
	var got := [rules.next_u32(), rules.next_u32(), rules.next_u32(), rules.next_u32(), rules.next_u32()]
	check(got == [3336926330, 1697253807, 2816511904, 1955480042, 718842323], "xorshift32 matches server: %s" % str(got))
	check(PuzzleRules.new().next_u32() != 0, "generator never returns zero for a non-zero seed")


func test_puzzle_fixture_replays() -> void:
	var fixture = JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/puzzle_replay.json"))
	check(typeof(fixture) == TYPE_DICTIONARY, "fixture file parses")
	if typeof(fixture) != TYPE_DICTIONARY:
		return
	var rules := PuzzleRules.new()
	rules.seed_with(int(fixture["seed"]))
	var board := PuzzleRules.empty_board()
	rules.spawn(board)
	rules.spawn(board)
	var dirs := {"L": Vector2i(-1, 0), "R": Vector2i(1, 0), "U": Vector2i(0, -1), "D": Vector2i(0, 1)}
	var score := 0
	var moves: String = fixture["moves"]
	var all_moved := true
	for letter in moves:
		var res: Dictionary = PuzzleRules.slide(board, dirs[letter])
		all_moved = all_moved and res["moved"]
		board = res["board"]
		score += int(res["gained"])
		rules.spawn(board)
	check(all_moved, "every fixture move changes the board")
	check(not PuzzleRules.any_move_possible(board), "fixture ends in a finished game")
	check(score == int(fixture["score"]), "fixture score replays exactly (%d)" % score)


# ---------- Chess helpers ----------

func chess_script() -> GDScript:
	return load("res://scripts/gameplay/chess_main.gd")


func state_from_fen(fen: String) -> Dictionary:
	var parts := fen.split(" ")
	var b: Array[int] = []
	b.resize(64)
	b.fill(0)
	var rows := parts[0].split("/")
	var kinds := {"p": 1, "n": 2, "b": 3, "r": 4, "q": 5, "k": 6}
	for i in 8:
		var rank := 7 - i
		var file := 0
		var row: String = rows[i]
		for idx in row.length():
			var ch := row.substr(idx, 1)
			if ch.is_valid_int():
				file += int(ch)
			else:
				var colour := 1 if ch == ch.to_upper() else -1
				b[rank * 8 + file] = kinds[ch.to_lower()] * colour
				file += 1
	var castle := 0
	if "K" in parts[2]:
		castle |= 1
	if "Q" in parts[2]:
		castle |= 2
	if "k" in parts[2]:
		castle |= 4
	if "q" in parts[2]:
		castle |= 8
	var ep := -1
	if parts[3] != "-":
		ep = (int(parts[3].substr(1, 1)) - 1) * 8 + (parts[3].unicode_at(0) - 97)
	return {"board": b, "turn": 1 if parts[1] == "w" else -1, "castle": castle, "ep": ep, "half": 0}


func perft(c, st: Dictionary, depth: int) -> int:
	if depth == 0:
		return 1
	var n := 0
	for m in c._legal_moves(st):
		n += perft(c, c._apply(st, m), depth - 1)
	return n


# ---------- Chess rules ----------

func test_chess_perft() -> void:
	var c = chess_script().new()
	var start: Dictionary = c._initial_state()
	check(perft(c, start, 1) == 20, "start position, depth 1")
	check(perft(c, start, 2) == 400, "start position, depth 2")
	check(perft(c, start, 3) == 8902, "start position, depth 3")
	# Standard perft positions with castling, en passant and promotion (published counts).
	var kiwipete := state_from_fen("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1")
	check(perft(c, kiwipete, 1) == 48, "kiwipete depth 1")
	check(perft(c, kiwipete, 2) == 2039, "kiwipete depth 2")
	var endgame := state_from_fen("8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1")
	check(perft(c, endgame, 2) == 191, "en passant endgame depth 2")
	check(perft(c, endgame, 3) == 2812, "en passant endgame depth 3")
	var promo := state_from_fen("r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1")
	check(perft(c, promo, 1) == 6, "promotion position depth 1")
	check(perft(c, promo, 2) == 264, "promotion position depth 2")
	c.free()


func test_chess_insufficient_material() -> void:
	var c = chess_script().new()
	check(c._insufficient_material(state_from_fen("8/8/8/4k3/8/8/8/4K3 w - - 0 1")["board"]), "bare kings is a dead draw")
	check(c._insufficient_material(state_from_fen("8/8/8/4k3/8/8/8/4KN2 w - - 0 1")["board"]), "king and knight against king")
	check(c._insufficient_material(state_from_fen("8/8/8/4k3/8/8/8/4KB2 w - - 0 1")["board"]), "king and bishop against king")
	check(c._insufficient_material(state_from_fen("5bk1/8/8/8/8/8/8/2B1K3 w - - 0 1")["board"]), "same-colour bishops each side")
	check(not c._insufficient_material(state_from_fen("4bk2/8/8/8/8/8/8/2B1K3 w - - 0 1")["board"]), "opposite-colour bishops can mate")
	check(not c._insufficient_material(state_from_fen("8/8/8/4k3/8/8/8/4KNN1 w - - 0 1")["board"]), "two knights are not automatic")
	check(not c._insufficient_material(state_from_fen("8/8/8/4k3/8/8/4P3/4K3 w - - 0 1")["board"]), "a pawn can still mate")
	var st := state_from_fen("8/8/8/4k3/8/8/8/4K3 w - - 0 1")
	check(c._game_result(st) == "insufficient", "game result reports insufficient material")
	c.free()


func test_chess_promotion_choices() -> void:
	var c = chess_script().new()
	var st := state_from_fen("4k3/P7/8/8/8/8/8/4K3 w - - 0 1")
	var promos := []
	for m in c._legal_moves(st):
		if m["from"] == 48 and m["to"] == 56:
			promos.append(m["promo"])
	promos.sort()
	check(promos == [2, 3, 4, 5], "a promotion offers knight, bishop, rook and queen")
	c.free()


func test_chess_mate_in_one() -> void:
	# Black to move: Re1 is mate, because the white king on g1 is boxed in by its own pawns.
	var c = chess_script().new()
	c.ai_budget_ms = 2000
	var st := state_from_fen("k3r3/8/8/8/8/8/5PPP/6K1 b - - 0 1")
	var m: Dictionary = c._choose_ai_move(st)
	var after: Dictionary = c._apply(st, m)
	check(c._game_result(after) == "black", "computer finds mate in one")
	c.free()


func test_chess_search_budget() -> void:
	# Dense positions with many checks. The old search could recurse without limit here.
	var c = chess_script().new()
	c.ai_budget_ms = 600
	var fens := [
		"r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R b KQkq - 0 1",
		"4k3/8/8/8/8/8/3q4/3QK3 b - - 0 1",
		"rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR b KQkq - 1 3",
	]
	for fen in fens:
		var st := state_from_fen(fen)
		var start: int = Time.get_ticks_msec()
		var m: Dictionary = c._choose_ai_move(st)
		var took: int = Time.get_ticks_msec() - start
		check(took < 600 + 400, "search stays inside its budget (%d ms) for %s" % [took, fen])
		check(c._legal_moves(st).has(m), "search returns a legal move for %s" % fen)
	c.free()
	await process_frame


# Runs the real scene: a human move, computer reply, undo, then resign.
func test_chess_scene_undo_and_resign() -> void:
	var scene: Node = load("res://scenes/games/chess.tscn").instantiate()
	root.add_child(scene)
	scene.size = Vector2(720, 1280)
	await process_frame
	scene.ai_budget_ms = 300
	scene._start()
	var start_board: Array = scene.state["board"].duplicate()
	scene._on_square(12)           # e2
	scene._on_square(28)           # e4
	check(scene.state["turn"] == -1 and scene.ai_pending, "human move hands the turn to the computer")
	scene._process(1.0)            # computer's delay passes and it moves
	check(scene.state["turn"] == 1, "computer replies and gives the turn back")
	check(scene.history_snapshots.size() == 1, "one undo step is recorded")
	scene._undo()
	check(scene.state["board"] == start_board, "undo restores the position before the human move")
	check(scene.state["turn"] == 1 and scene.history.size() == 1, "undo restores turn and repetition history")
	scene._on_square(12)
	scene._on_square(28)
	scene._process(1.0)
	scene._resign()
	check(not scene.playing, "resign ends the game")
	check(scene.banner.begins_with("You resigned"), "resign shows its own message")
	scene.queue_free()
	await process_frame


# Runs the real scene: a promotion is offered and the player picks a knight.
func test_chess_promotion_chooser() -> void:
	var scene: Node = load("res://scenes/games/chess.tscn").instantiate()
	root.add_child(scene)
	scene.size = Vector2(720, 1280)
	await process_frame
	scene._start()
	scene.state = state_from_fen("4k3/P7/8/8/8/8/8/4K3 w - - 0 1")
	scene._on_square(48)           # a7
	scene._on_square(56)           # a8 needs a choice
	check(scene.pending_promo.size() == 4, "promotion waits for the player's choice")
	var knight_rect: Rect2 = scene._promo_rect(3)
	scene._gui_input(_click(knight_rect.get_center()))
	check(scene.pending_promo.is_empty(), "choice is taken")
	check(scene.state["board"][56] == 2, "the pawn becomes the chosen knight")
	scene.queue_free()
	await process_frame


func _click(pos: Vector2) -> InputEventMouseButton:
	var ev := InputEventMouseButton.new()
	ev.button_index = MOUSE_BUTTON_LEFT
	ev.pressed = true
	ev.position = pos
	return ev


# ---------- every scene ----------

func test_all_scenes_run() -> void:
	for path in SCENES:
		var node: Node = load(path).instantiate()
		root.add_child(node)
		for i in 30:
			await process_frame
		check(is_instance_valid(node), "scene runs for 30 frames: " + path)
		node.queue_free()
		await process_frame

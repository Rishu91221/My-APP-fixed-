extends Control
# MY-APP Puzzle: slide tiles on a 4x4 grid. Equal tiles merge into their sum.
# Score = total of every merge. The run ends when no move is possible.
# Swipe, or use the arrow keys. Everything is drawn in code.
#
# The run is reproducible: a seed fixes every tile spawn, and the move list is sent with the
# score. The server replays the moves and accepts only the score the replay produces.
# Rules are in puzzle_rules.gd, which server/src/puzzle.js mirrors.

const SWIPE_MIN := 50.0
const COLOR_BG := Color(0.08, 0.1, 0.16)
const COLOR_BOARD := Color(0.14, 0.17, 0.26)
const COLOR_EMPTY := Color(0.2, 0.24, 0.35)
const COLOR_TEXT_DARK := Color(0.12, 0.12, 0.12)
const COLOR_TEXT_LIGHT := Color(1, 1, 1)
const DIR_CHARS := {"L": Vector2i(-1, 0), "R": Vector2i(1, 0), "U": Vector2i(0, -1), "D": Vector2i(0, 1)}

var sound: Sound
var skin_key := "default"
var rules := PuzzleRules.new()
var board: Array[int] = []          # 16 cells, row by row. 0 means empty.
var score := 0
var moves := 0
var move_log := ""                   # one letter per successful move: L, R, U or D
var seed_value := 1
var elapsed := 0.0
var fps_sum := 0.0
var fps_samples := 0
var playing := false
var swipe_start := Vector2.ZERO
var banner := ""


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP
	sound = Sound.new()
	add_child(sound)
	var cfg := BridgeConfig.load()
	skin_key = str(cfg.get("skinKey", "default"))
	sound.enabled = bool(cfg.get("sfx", true))
	banner = "MY-APP Puzzle\n\nTap to start\n\nSwipe to slide tiles. Equal tiles merge."
	queue_redraw()


func _start() -> void:
	seed_value = randi_range(1, 0x7FFFFFFE)
	rules.seed_with(seed_value)
	board = PuzzleRules.empty_board()
	score = 0
	moves = 0
	move_log = ""
	elapsed = 0.0
	fps_sum = 0.0
	fps_samples = 0
	playing = true
	banner = ""
	rules.spawn(board)
	rules.spawn(board)
	queue_redraw()


func _move(dir_char: String) -> bool:
	var res: Dictionary = PuzzleRules.slide(board, DIR_CHARS[dir_char])
	if not res["moved"]:
		return false
	board = res["board"]
	score += int(res["gained"])
	moves += 1
	move_log += dir_char
	sound.beep(520.0 + minf(float(res["gained"]), 512.0), 0.05, 0.1)
	rules.spawn(board)
	if not PuzzleRules.any_move_possible(board):
		_end_run()
	return true


func _end_run() -> void:
	playing = false
	sound.fail()
	var avg_fps := (fps_sum / fps_samples) if fps_samples > 0 else 0.0
	banner = "No moves left\n\nScore %d\n%d moves\n\nTap to play again" % [score, moves]
	var result := BridgeConfig.result(score, skin_key, 0, 0, elapsed, avg_fps)
	result["replay"] = {"seed": seed_value, "moves": move_log}
	BridgeConfig.report(result)


func _gui_input(event: InputEvent) -> void:
	if not (event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT):
		return
	if event.pressed:
		swipe_start = event.position
		return
	if not playing:
		_start()
		return
	var d: Vector2 = event.position - swipe_start
	if absf(d.x) < SWIPE_MIN and absf(d.y) < SWIPE_MIN:
		return
	if absf(d.x) > absf(d.y):
		_move("R" if d.x > 0.0 else "L")
	else:
		_move("D" if d.y > 0.0 else "U")
	queue_redraw()


func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("ui_accept") and not playing:
		_start()
		return
	if not playing:
		return
	var dir_char := ""
	if event.is_action_pressed("ui_left"):
		dir_char = "L"
	elif event.is_action_pressed("ui_right"):
		dir_char = "R"
	elif event.is_action_pressed("ui_up"):
		dir_char = "U"
	elif event.is_action_pressed("ui_down"):
		dir_char = "D"
	if dir_char != "":
		_move(dir_char)
		queue_redraw()


func _process(delta: float) -> void:
	if playing:
		elapsed += delta
		fps_sum += Engine.get_frames_per_second()
		fps_samples += 1


func _tile_color(v: int) -> Color:
	if v == 0:
		return COLOR_EMPTY
	var level := int(log(float(v)) / log(2.0))
	return Color.from_hsv(fmod(0.08 + level * 0.07, 1.0), 0.55, 0.95)


func _draw() -> void:
	var w := size.x
	var h := size.y
	draw_rect(Rect2(Vector2.ZERO, size), COLOR_BG)
	var font := ThemeDB.fallback_font

	var board_px := minf(w - 48.0, 620.0)
	var origin := Vector2((w - board_px) * 0.5, h * 0.3)
	var gap := 12.0
	var cell := (board_px - gap * (PuzzleRules.SIZE + 1)) / PuzzleRules.SIZE

	draw_string(font, Vector2(0, origin.y - 60.0),
		"Score %d" % score, HORIZONTAL_ALIGNMENT_CENTER, w, 40, COLOR_TEXT_LIGHT)
	draw_rect(Rect2(origin, Vector2.ONE * board_px), COLOR_BOARD)

	for r in PuzzleRules.SIZE:
		for c in PuzzleRules.SIZE:
			var v := 0
			if board.size() == PuzzleRules.CELLS:
				v = board[r * PuzzleRules.SIZE + c]
			var p := origin + Vector2(gap + c * (cell + gap), gap + r * (cell + gap))
			draw_rect(Rect2(p, Vector2.ONE * cell), _tile_color(v))
			if v != 0:
				var label := str(v)
				var fsize := 56 if v < 1000 else 40
				draw_string(font, p + Vector2(0, cell * 0.5 + fsize * 0.35), label,
					HORIZONTAL_ALIGNMENT_CENTER, cell, fsize, COLOR_TEXT_DARK)

	if banner != "":
		draw_rect(Rect2(0, 0, w, h), Color(0, 0, 0, 0.6))
		var y := h * 0.35
		for line in banner.split("\n"):
			draw_string(font, Vector2(0, y), line, HORIZONTAL_ALIGNMENT_CENTER, w, 34, COLOR_TEXT_LIGHT)
			y += 46.0

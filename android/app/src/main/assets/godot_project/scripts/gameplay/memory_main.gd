extends Control
# MY-APP Memory: find all eight pairs on a 4x4 grid.
# Score = 1000, minus 25 for each attempt beyond the eight needed, minus 3 per second.
# Cards are drawn as coloured shapes, so no font or emoji support is needed.

const COLUMNS := 4
const ROWS := 4
const PAIRS := 8
const MIN_ATTEMPTS := 8
const MAX_SCORE := 1000
const PENALTY_PER_EXTRA_ATTEMPT := 25
const PENALTY_PER_SECOND := 3
const MISMATCH_DELAY := 0.8
const GAP := 12.0
const PALETTE := [
	Color(0.95, 0.35, 0.35), Color(0.35, 0.7, 0.95), Color(0.95, 0.8, 0.3), Color(0.5, 0.9, 0.5),
	Color(0.8, 0.5, 0.95), Color(0.95, 0.6, 0.3), Color(0.4, 0.9, 0.85), Color(0.95, 0.5, 0.7),
]
const COLOR_BG := Color(0.06, 0.08, 0.14)
const COLOR_BACK := Color(0.2, 0.26, 0.4)
const COLOR_MATCHED_TINT := Color(1, 1, 1, 0.35)
const COLOR_TEXT := Color(1, 1, 1)

var sound: Sound
var skin_key := "default"
var cards: Array = []               # {color, shape, up, matched}
var first := -1
var second := -1
var mismatch_timer := 0.0
var attempts := 0
var matched_pairs := 0
var elapsed := 0.0
var fps_sum := 0.0
var fps_samples := 0
var playing := false
var banner := ""


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP
	sound = Sound.new()
	add_child(sound)
	var cfg := BridgeConfig.load()
	skin_key = str(cfg.get("skinKey", "default"))
	sound.enabled = bool(cfg.get("sfx", true))
	banner = "MY-APP Memory\n\nTap to start\n\nFind all eight pairs. Fewer attempts score more."
	queue_redraw()


func _start() -> void:
	cards.clear()
	for p in PAIRS:
		for copy in 2:
			cards.append({"color": PALETTE[p], "shape": p % 4, "up": false, "matched": false})
	cards.shuffle()
	first = -1
	second = -1
	mismatch_timer = 0.0
	attempts = 0
	matched_pairs = 0
	elapsed = 0.0
	fps_sum = 0.0
	fps_samples = 0
	playing = true
	banner = ""
	queue_redraw()


# Board layout shared by drawing and tap detection, so the two always agree.
func _board_origin() -> Vector2:
	var board_px := _board_px()
	return Vector2((size.x - board_px) * 0.5, size.y * 0.22)


func _board_px() -> float:
	return minf(size.x - 48.0, 620.0)


func _cell_size() -> float:
	return (_board_px() - GAP * (COLUMNS + 1)) / COLUMNS


func _cell_rect(i: int) -> Rect2:
	var r := i / COLUMNS
	var c := i % COLUMNS
	var cell := _cell_size()
	var p := _board_origin() + Vector2(GAP + c * (cell + GAP), GAP + r * (cell + GAP))
	return Rect2(p, Vector2.ONE * cell)


func _cell_at(pos: Vector2) -> int:
	for i in cards.size():
		if _cell_rect(i).has_point(pos):
			return i
	return -1


func _gui_input(event: InputEvent) -> void:
	if not (event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and event.pressed):
		return
	if not playing:
		_start()
		return
	_flip(_cell_at(event.position))


func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("ui_accept") and not playing:
		_start()


func _flip(i: int) -> void:
	# Ignore taps while a mismatch is showing, on matched cards, and on cards already face up.
	if i < 0 or mismatch_timer > 0.0:
		return
	var card: Dictionary = cards[i]
	if card["up"] or card["matched"]:
		return
	card["up"] = true
	sound.beep(480.0 + 40.0 * (i % 4), 0.05, 0.08)
	if first == -1:
		first = i
	else:
		second = i
		attempts += 1
		var a: Dictionary = cards[first]
		var b: Dictionary = cards[second]
		if a["color"] == b["color"]:
			a["matched"] = true
			b["matched"] = true
			matched_pairs += 1
			sound.success()
			first = -1
			second = -1
			if matched_pairs == PAIRS:
				_end_run()
		else:
			mismatch_timer = MISMATCH_DELAY
	queue_redraw()


func _process(delta: float) -> void:
	if not playing:
		return
	elapsed += delta
	fps_sum += Engine.get_frames_per_second()
	fps_samples += 1
	if mismatch_timer > 0.0:
		mismatch_timer -= delta
		if mismatch_timer <= 0.0:
			cards[first]["up"] = false
			cards[second]["up"] = false
			first = -1
			second = -1
	queue_redraw()


func final_score() -> int:
	var extra := maxi(0, attempts - MIN_ATTEMPTS)
	var score := MAX_SCORE - extra * PENALTY_PER_EXTRA_ATTEMPT - int(elapsed) * PENALTY_PER_SECOND
	return clampi(score, 0, MAX_SCORE)


func _end_run() -> void:
	playing = false
	sound.success()
	var score := final_score()
	var avg_fps := (fps_sum / fps_samples) if fps_samples > 0 else 0.0
	banner = "All pairs found!\n\nScore %d\n%d attempts, %d seconds\n\nTap to play again" % [
		score, attempts, int(elapsed)]
	BridgeConfig.report(BridgeConfig.result(score, skin_key, 0, 0, elapsed, avg_fps))


func _draw() -> void:
	var w := size.x
	var h := size.y
	draw_rect(Rect2(Vector2.ZERO, size), COLOR_BG)
	var font := ThemeDB.fallback_font

	if playing or cards.size() > 0:
		draw_string(font, Vector2(24, 48),
			"Attempts %d   Pairs %d/%d   %d s" % [attempts, matched_pairs, PAIRS, int(elapsed)],
			HORIZONTAL_ALIGNMENT_LEFT, -1, 28, COLOR_TEXT)

	for i in cards.size():
		var card: Dictionary = cards[i]
		var rect := _cell_rect(i)
		if card["up"] or card["matched"]:
			draw_rect(rect, Color.WHITE)
			_draw_shape(rect, card["shape"], card["color"])
			if card["matched"]:
				draw_rect(rect, COLOR_MATCHED_TINT)
		else:
			draw_rect(rect, COLOR_BACK)
			draw_string(font, rect.position + Vector2(0, rect.size.y * 0.6), "?",
				HORIZONTAL_ALIGNMENT_CENTER, rect.size.x, 64, COLOR_TEXT)

	if banner != "":
		draw_rect(Rect2(0, 0, w, h), Color(0, 0, 0, 0.6))
		var y := h * 0.35
		for line in banner.split("\n"):
			draw_string(font, Vector2(0, y), line, HORIZONTAL_ALIGNMENT_CENTER, w, 34, COLOR_TEXT)
			y += 46.0


func _draw_shape(rect: Rect2, shape: int, color: Color) -> void:
	var c := rect.get_center()
	var r := rect.size.x * 0.3
	match shape:
		0:
			draw_circle(c, r, color)
		1:
			draw_rect(Rect2(c - Vector2.ONE * r, Vector2.ONE * r * 2.0), color)
		2:
			draw_colored_polygon(PackedVector2Array([
				c + Vector2(0, -r), c + Vector2(r, r), c + Vector2(-r, r),
			]), color)
		_:
			draw_colored_polygon(PackedVector2Array([
				c + Vector2(0, -r), c + Vector2(r, 0), c + Vector2(0, r), c + Vector2(-r, 0),
			]), color)

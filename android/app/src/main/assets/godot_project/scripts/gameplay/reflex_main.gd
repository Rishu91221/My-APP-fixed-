extends Control
# MY-APP Reflex: tap the moment the screen turns green. Five rounds.
# Early taps count as false starts and add a penalty delay.
# Score = 1000 minus the average reaction time in ms, floored at 0, so faster means higher.

const ROUNDS := 5
const MIN_WAIT := 1.5
const MAX_WAIT := 4.0
const FALSE_START_PENALTY := 0.6
const COOLDOWN := 0.8
const COLOR_WAIT := Color(0.55, 0.12, 0.12)
const COLOR_READY := Color(0.1, 0.7, 0.25)
const COLOR_IDLE := Color(0.08, 0.1, 0.16)

var bg: ColorRect
var label: Label
var state := "idle"   # idle | waiting | ready | cooldown | done
var round_index := 0
var timer := 0.0
var ready_at_ms := 0
var reactions: Array[int] = []
var false_starts := 0
var elapsed := 0.0
var fps_sum := 0.0
var fps_samples := 0
var skin_key := "default"


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var cfg := BridgeConfig.load()
	skin_key = str(cfg.get("skinKey", "default"))

	bg = ColorRect.new()
	bg.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	bg.color = COLOR_IDLE
	add_child(bg)

	label = Label.new()
	label.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	label.add_theme_font_size_override("font_size", 44)
	add_child(label)

	_show_idle()


func _show_idle() -> void:
	state = "idle"
	bg.color = COLOR_IDLE
	label.text = "MY-APP Reflex\n\nTap to start\n\nTap when the screen turns green"


func _start() -> void:
	round_index = 0
	reactions.clear()
	false_starts = 0
	elapsed = 0.0
	fps_sum = 0.0
	fps_samples = 0
	_begin_round()


func _begin_round() -> void:
	if round_index >= ROUNDS:
		_finish()
		return
	state = "waiting"
	bg.color = COLOR_WAIT
	label.text = "Wait for green...\nRound %d of %d" % [round_index + 1, ROUNDS]
	timer = randf_range(MIN_WAIT, MAX_WAIT)


func _process(delta: float) -> void:
	if state == "idle" or state == "done":
		return
	elapsed += delta
	fps_sum += Engine.get_frames_per_second()
	fps_samples += 1
	timer -= delta
	match state:
		"waiting":
			if timer <= 0.0:
				state = "ready"
				bg.color = COLOR_READY
				label.text = "TAP!"
				ready_at_ms = Time.get_ticks_msec()
		"cooldown":
			if timer <= 0.0:
				_begin_round()


func _gui_input(event: InputEvent) -> void:
	# Only mouse clicks count. Godot sends touches as emulated mouse clicks, so handling
	# both InputEventScreenTouch and InputEventMouseButton would count one tap twice.
	var pressed: bool = (event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and event.pressed) \
		or event.is_action_pressed("ui_accept")
	if not pressed:
		return
	match state:
		"idle", "done":
			_reset_for_new_game()
		"waiting":
			# Tapping early is a false start. The round restarts after a short penalty.
			false_starts += 1
			timer += FALSE_START_PENALTY
			label.text = "Too early!\nWait for green..."
		"ready":
			var reaction := Time.get_ticks_msec() - ready_at_ms
			reactions.append(reaction)
			round_index += 1
			state = "cooldown"
			bg.color = COLOR_IDLE
			label.text = "%d ms" % reaction
			timer = COOLDOWN


func _reset_for_new_game() -> void:
	_start()


func _finish() -> void:
	state = "done"
	bg.color = COLOR_IDLE
	var total := 0
	for r in reactions:
		total += r
	var avg_ms := float(total) / reactions.size() if reactions.size() > 0 else 0.0
	var score := maxi(0, 1000 - int(round(avg_ms)))
	var avg_fps := (fps_sum / fps_samples) if fps_samples > 0 else 0.0

	label.text = "Average: %d ms\nFalse starts: %d\nScore: %d\n\nTap to play again" % [
		int(round(avg_ms)), false_starts, score,
	]

	BridgeConfig.report({
		"score": score,
		"distance": 0,
		"coins": 0,
		"duration": snappedf(elapsed, 0.1),
		"avgFps": snappedf(avg_fps, 0.1),
		"jumps": 0,
		"slides": 0,
		"shieldSaves": 0,
		"skin": skin_key,
	})

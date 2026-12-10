extends Control
# MY-APP Car Racing: three-lane highway. Dodge traffic, collect coins.
# Tap or swipe to change lanes. Score = metres + 10 per coin, the same rule as Rush.
# Everything is drawn in code, so the scene holds only this script.

const LANE_OFFSET := 170.0
const CAR_SIZE := Vector2(96, 156)
const START_SPEED := 420.0
const MAX_SPEED := 900.0            # px/s. At 20 px per metre this is 45 m/s, the server's bound.
const ACCEL := 14.0                 # px/s gained per second
const PX_PER_METRE := 20.0
const LANE_LERP := 14.0
const SWIPE_MIN := 60.0
const SPAWN_MIN := 0.55
const SPAWN_MAX := 1.2
const COIN_CHANCE := 0.4
const DASH_PERIOD := 80.0
const ROAD_HALF_WIDTH := LANE_OFFSET * 1.5 + 40.0
const PLAYER_BOTTOM_MARGIN := 260.0
const COLOR_SKY := Color(0.04, 0.05, 0.1)
const COLOR_ROAD := Color(0.14, 0.14, 0.17)
const COLOR_DASH := Color(0.8, 0.8, 0.8, 0.5)
const COLOR_COIN := Color(1.0, 0.85, 0.2)
const TRAFFIC_COLORS := [Color(0.9, 0.3, 0.2), Color(0.6, 0.3, 0.9), Color(0.95, 0.7, 0.2), Color(0.3, 0.8, 0.5)]

var sound: Sound
var skin_key := "default"
var car_color := Color(0.2, 0.8, 1.0)

var alive := false
var paused := false
var lane := 1
var car_x := -1.0                   # drawn x; -1 means "not placed yet"
var speed := START_SPEED
var traveled := 0.0                 # px
var coins := 0
var elapsed := 0.0
var fps_sum := 0.0
var fps_samples := 0
var spawn_timer := 1.0
var dash_offset := 0.0
var traffic: Array = []             # {lane, y, color}
var pickups: Array = []             # {lane, y}
var swipe_start := Vector2.ZERO
var banner := ""


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP
	sound = Sound.new()
	add_child(sound)
	var cfg := BridgeConfig.load()
	skin_key = str(cfg.get("skinKey", "default"))
	car_color = Color(str(cfg.get("skinColor", "#33CCFF")))
	sound.enabled = bool(cfg.get("sfx", true))
	banner = "MY-APP Car Racing\n\nTap to start\n\nTap or swipe left and right to change lanes"
	queue_redraw()


func _lane_x(l: int) -> float:
	return size.x * 0.5 + (l - 1) * LANE_OFFSET


func _player_y() -> float:
	return size.y - PLAYER_BOTTOM_MARGIN


func _start() -> void:
	alive = true
	paused = false
	lane = 1
	car_x = _lane_x(lane)
	speed = START_SPEED
	traveled = 0.0
	coins = 0
	elapsed = 0.0
	fps_sum = 0.0
	fps_samples = 0
	spawn_timer = 1.0
	traffic.clear()
	pickups.clear()
	banner = ""


func _change_lane(dir: int) -> void:
	if alive and not paused:
		lane = clampi(lane + dir, 0, 2)


func _toggle_pause() -> void:
	if not alive:
		return
	paused = not paused
	banner = "Paused\n\nTap or press Escape to resume" if paused else ""


func _gui_input(event: InputEvent) -> void:
	if not (event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT):
		return
	if event.pressed:
		swipe_start = event.position
		return
	# Decide on release so a tap that restarts the game cannot also change lanes.
	if not alive:
		_start()
		return
	if paused:
		_toggle_pause()
		return
	var d: Vector2 = event.position - swipe_start
	if absf(d.x) >= SWIPE_MIN and absf(d.x) > absf(d.y):
		_change_lane(1 if d.x > 0.0 else -1)
	elif absf(d.x) < SWIPE_MIN and absf(d.y) < SWIPE_MIN:
		_change_lane(1 if event.position.x > size.x * 0.5 else -1)


func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("ui_accept") and not alive:
		_start()
	elif event.is_action_pressed("ui_cancel"):
		_toggle_pause()
	elif event.is_action_pressed("ui_left"):
		_change_lane(-1)
	elif event.is_action_pressed("ui_right"):
		_change_lane(1)


func _process(delta: float) -> void:
	if alive and not paused:
		elapsed += delta
		fps_sum += Engine.get_frames_per_second()
		fps_samples += 1
		_advance(delta)
	queue_redraw()


func _advance(delta: float) -> void:
	speed = minf(MAX_SPEED, speed + ACCEL * delta)
	var step := speed * delta
	traveled += step
	dash_offset = fmod(dash_offset + step, DASH_PERIOD)
	car_x = lerpf(car_x, _lane_x(lane), minf(1.0, LANE_LERP * delta))

	for t in traffic:
		t["y"] += step
	for p in pickups:
		p["y"] += step

	spawn_timer -= delta
	if spawn_timer <= 0.0:
		_spawn_row()
		spawn_timer = randf_range(SPAWN_MIN, SPAWN_MAX)

	var limit := size.y + CAR_SIZE.y
	traffic = traffic.filter(func(t): return t["y"] < limit)
	pickups = pickups.filter(func(p): return p["y"] < limit)

	_collect_pickups()
	if _hit_traffic():
		_end_run()


func _spawn_row() -> void:
	# Block one or two lanes but always leave at least one open.
	var lanes := [0, 1, 2]
	lanes.shuffle()
	var blocked_count := 1 + (randi() % 2)
	var blocked := lanes.slice(0, blocked_count)
	var open := lanes.slice(blocked_count)
	for l in blocked:
		traffic.append({
			"lane": l,
			"y": -CAR_SIZE.y,
			"color": TRAFFIC_COLORS[randi() % TRAFFIC_COLORS.size()],
		})
	if randf() < COIN_CHANCE and not open.is_empty():
		var coin_lane: int = open[randi() % open.size()]
		for k in 3:
			pickups.append({"lane": coin_lane, "y": -60.0 - k * 60.0})


func _collect_pickups() -> void:
	var px := car_x
	var py := _player_y()
	for i in range(pickups.size() - 1, -1, -1):
		var p = pickups[i]
		var cx := _lane_x(p["lane"])
		var cy: float = p["y"]
		if absf(cx - px) < CAR_SIZE.x * 0.5 + 14.0 and absf(cy - py) < CAR_SIZE.y * 0.5 + 14.0:
			coins += 1
			sound.beep(880.0, 0.05)
			pickups.remove_at(i)


func _hit_traffic() -> bool:
	var px := car_x
	var py := _player_y()
	for t in traffic:
		var tx := _lane_x(t["lane"])
		if absf(tx - px) < CAR_SIZE.x * 0.9 and absf(float(t["y"]) - py) < CAR_SIZE.y * 0.9:
			return true
	return false


func _end_run() -> void:
	alive = false
	sound.fail()
	var metres := int(traveled / PX_PER_METRE)
	var score := metres + coins * 10
	var avg_fps := (fps_sum / fps_samples) if fps_samples > 0 else 0.0
	banner = "CRASH\n\nScore %d\n%d m, %d coins\n\nTap to race again" % [score, metres, coins]
	BridgeConfig.report(BridgeConfig.result(score, skin_key, metres, coins, elapsed, avg_fps))


func _draw() -> void:
	var w := size.x
	var h := size.y
	draw_rect(Rect2(Vector2.ZERO, size), COLOR_SKY)
	draw_rect(Rect2(w * 0.5 - ROAD_HALF_WIDTH, 0, ROAD_HALF_WIDTH * 2.0, h), COLOR_ROAD)

	# Lane dividers scroll with the road so the motion reads as speed.
	for i in 2:
		var x := w * 0.5 + (i * 2 - 1) * (LANE_OFFSET * 0.5)
		var y := dash_offset - DASH_PERIOD
		while y < h:
			draw_rect(Rect2(x - 3.0, y, 6.0, 40.0), COLOR_DASH)
			y += DASH_PERIOD

	for p in pickups:
		draw_circle(Vector2(_lane_x(p["lane"]), p["y"]), 16.0, COLOR_COIN)

	for t in traffic:
		_draw_car(Vector2(_lane_x(t["lane"]), t["y"]), t["color"])

	if car_x < 0.0:
		car_x = _lane_x(lane)
	_draw_car(Vector2(car_x, _player_y()), car_color)

	var font := ThemeDB.fallback_font
	if alive:
		var metres := int(traveled / PX_PER_METRE)
		draw_string(font, Vector2(24, 48),
			"%d m   Coins %d   Speed %d" % [metres, coins, int(speed / PX_PER_METRE * 3.6)],
			HORIZONTAL_ALIGNMENT_LEFT, -1, 28, Color.WHITE)
	if banner != "":
		draw_rect(Rect2(0, 0, w, h), Color(0, 0, 0, 0.55))
		var y := h * 0.35
		for line in banner.split("\n"):
			draw_string(font, Vector2(0, y), line, HORIZONTAL_ALIGNMENT_CENTER, w, 34, Color.WHITE)
			y += 46.0


func _draw_car(center: Vector2, color: Color) -> void:
	var top_left := center - CAR_SIZE * 0.5
	draw_rect(Rect2(top_left, CAR_SIZE), color)
	draw_rect(Rect2(top_left + Vector2(10, 22), Vector2(CAR_SIZE.x - 20, 36)), color.darkened(0.55))
	draw_rect(Rect2(top_left + Vector2(0, CAR_SIZE.y - 14), Vector2(CAR_SIZE.x, 14)), color.darkened(0.35))

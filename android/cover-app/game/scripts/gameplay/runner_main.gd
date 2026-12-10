extends Node3D
# MY-APP Rush: three-lane endless runner.
# The world is built in code, so the scene file only holds the root node.
# Settings come from BridgeConfig; each finished run goes back through BridgeConfig.report().

const LANES := [-2.5, 0.0, 2.5]
const START_SPEED := 14.0
const MAX_SPEED := 34.0
const JUMP_VELOCITY := 8.0
const GRAVITY := 22.0
const SLIDE_TIME := 0.7
const LANE_LERP := 14.0
const SPAWN_AHEAD := 80.0
const CULL_Z := 12.0
const SWIPE_MIN := 60.0
const STANDING_HEIGHT := 1.6
const SLIDING_HEIGHT := 0.8
const OVERHEAD_BOTTOM := 1.55
const HURDLE_TOP := 1.0
const STRIPE_COUNT := 12
const STRIPE_SPACING := 6.0
const MAGNET_TIME := 6.0
const MAGNET_RANGE := 6.0
const MAGNET_PULL := 10.0
const POWERUP_CHANCE := 0.12
const MAX_SHIELD := 1
const MIX_RATE := 22050.0
const MUSIC_NOTE_SECONDS := 0.25
# A short looping phrase in C major. The music is generated, so no audio files are needed.
const MUSIC_NOTES := [261.63, 329.63, 392.00, 523.25, 392.00, 329.63, 293.66, 349.23]

var player: MeshInstance3D
var hud: Label
var banner: Label
var stripes: Array[MeshInstance3D] = []
var obstacles: Array = []  # each entry: {"node": Node3D, "kind": String}
var pickups: Array = []    # each entry: {"node": Node3D, "kind": "coin" | "shield" | "magnet"}

var sfx: AudioStreamPlayer
var sfx_playback: AudioStreamGeneratorPlayback
var music: AudioStreamPlayer
var music_playback: AudioStreamGeneratorPlayback
var music_frame := 0
var skin_key := "default"
var skin_color := Color(0.2, 0.8, 1.0)
var sfx_on := true

var alive := false
var paused := false
var speed := START_SPEED
var distance := 0.0
var coins := 0
var elapsed := 0.0
var lane := 1
var last_clear_lane := 1
var jump_y := 0.0
var y_vel := 0.0
var slide_timer := 0.0
var next_row_at := 20.0
var shield_charges := 0
var magnet_timer := 0.0
var jumps := 0
var slides := 0
var shield_saves := 0
var fps_sum := 0.0
var fps_samples := 0
var swipe_start := Vector2.ZERO


func _ready() -> void:
	randomize()
	_apply_config(BridgeConfig.load())
	_build_world()
	_build_audio()
	_start_run()


func _apply_config(cfg: Dictionary) -> void:
	skin_key = str(cfg.get("skinKey", "default"))
	skin_color = Color(str(cfg.get("skinColor", "#33CCFF")))
	sfx_on = bool(cfg.get("sfx", true))


func _build_world() -> void:
	var env_node := WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.04, 0.05, 0.1)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.45, 0.5, 0.65)
	env.glow_enabled = true
	env.fog_enabled = true
	env.fog_density = 0.015
	env.fog_light_color = Color(0.1, 0.12, 0.2)
	env_node.environment = env
	add_child(env_node)

	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-50, 30, 0)
	sun.shadow_enabled = true
	add_child(sun)

	var cam := Camera3D.new()
	add_child(cam)
	cam.position = Vector3(0, 4.5, 9)
	cam.look_at(Vector3(0, 1, -5), Vector3.UP)

	player = MeshInstance3D.new()
	var body := BoxMesh.new()
	body.size = Vector3(1.0, STANDING_HEIGHT, 1.0)
	player.mesh = body
	player.material_override = _material(skin_color, true)
	add_child(player)

	for i in STRIPE_COUNT:
		var s := MeshInstance3D.new()
		var m := BoxMesh.new()
		m.size = Vector3(9.0, 0.1, 4.0)
		s.mesh = m
		s.material_override = _material(Color(0.12, 0.14, 0.22))
		add_child(s)
		s.position = Vector3(0, -0.05, -i * STRIPE_SPACING)
		stripes.append(s)

	var layer := CanvasLayer.new()
	add_child(layer)
	hud = Label.new()
	hud.position = Vector2(24, 24)
	hud.add_theme_font_size_override("font_size", 28)
	layer.add_child(hud)
	banner = Label.new()
	banner.position = Vector2(24, 180)
	banner.add_theme_font_size_override("font_size", 40)
	layer.add_child(banner)


func _build_audio() -> void:
	sfx = _make_generator_player(-6.0)
	sfx_playback = sfx.get_stream_playback() as AudioStreamGeneratorPlayback
	music = _make_generator_player(-14.0)
	music_playback = music.get_stream_playback() as AudioStreamGeneratorPlayback


func _make_generator_player(volume_db: float) -> AudioStreamPlayer:
	var p := AudioStreamPlayer.new()
	var gen := AudioStreamGenerator.new()
	gen.mix_rate = MIX_RATE
	gen.buffer_length = 0.2
	p.stream = gen
	p.volume_db = volume_db
	add_child(p)
	p.play()
	return p


# Plays a short sine tone. Silent when sound is off or the buffer is full.
func _beep(freq: float, seconds: float) -> void:
	if not sfx_on or sfx_playback == null:
		return
	var frames := int(MIX_RATE * seconds)
	for i in frames:
		if not sfx_playback.can_push_buffer(1):
			break
		var t := float(i) / MIX_RATE
		var v := sin(TAU * freq * t) * 0.15
		sfx_playback.push_frame(Vector2(v, v))


# Keeps the music buffer full. Each note decays, which gives a plucked sound.
func _fill_music() -> void:
	if not sfx_on or music_playback == null:
		return
	var per_note := int(MIX_RATE * MUSIC_NOTE_SECONDS)
	while music_playback.can_push_buffer(256):
		for i in 256:
			var note_index := (music_frame / per_note) % MUSIC_NOTES.size()
			var position_in_note := float(music_frame % per_note) / per_note
			var envelope := 1.0 - position_in_note
			var t := float(music_frame) / MIX_RATE
			var v := sin(TAU * MUSIC_NOTES[note_index] * t) * 0.06 * envelope
			music_playback.push_frame(Vector2(v, v))
			music_frame += 1


# Short burst of particles for pickups and crashes. It frees itself after one second.
func _burst(pos: Vector3, color: Color) -> void:
	var p := CPUParticles3D.new()
	p.one_shot = true
	p.emitting = true
	p.amount = 16
	p.lifetime = 0.5
	p.explosiveness = 1.0
	p.spread = 180.0
	p.initial_velocity_min = 2.0
	p.initial_velocity_max = 5.0
	p.gravity = Vector3(0, -6, 0)
	p.scale_amount_min = 0.5
	p.scale_amount_max = 1.0
	var mesh := SphereMesh.new()
	mesh.radius = 0.08
	mesh.height = 0.16
	mesh.material = _material(color, true)
	p.mesh = mesh
	p.position = pos
	add_child(p)
	get_tree().create_timer(1.0).timeout.connect(p.queue_free)


func _start_run() -> void:
	for o in obstacles:
		o["node"].queue_free()
	for p in pickups:
		p["node"].queue_free()
	obstacles.clear()
	pickups.clear()

	alive = true
	paused = false
	speed = START_SPEED
	distance = 0.0
	coins = 0
	elapsed = 0.0
	lane = 1
	last_clear_lane = 1
	jump_y = 0.0
	y_vel = 0.0
	slide_timer = 0.0
	next_row_at = 20.0
	shield_charges = 0
	magnet_timer = 0.0
	jumps = 0
	slides = 0
	shield_saves = 0
	fps_sum = 0.0
	fps_samples = 0
	player.position = Vector3(LANES[lane], STANDING_HEIGHT / 2.0, 0.0)
	player.scale = Vector3.ONE
	banner.text = ""


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventScreenTouch:
		if event.pressed:
			swipe_start = event.position
			if not alive:
				_start_run()
		else:
			if paused:
				_toggle_pause()
			else:
				_handle_swipe(event.position - swipe_start)
	elif event.is_action_pressed("ui_accept") and not alive:
		_start_run()
	elif event.is_action_pressed("ui_cancel") and alive:
		_toggle_pause()
	elif alive and not paused:
		if event.is_action_pressed("ui_left"):
			_change_lane(-1)
		elif event.is_action_pressed("ui_right"):
			_change_lane(1)
		elif event.is_action_pressed("ui_up"):
			_jump()
		elif event.is_action_pressed("ui_down"):
			_slide()


func _toggle_pause() -> void:
	paused = not paused
	banner.text = "Paused\nTap or press Esc to resume" if paused else ""


func _handle_swipe(d: Vector2) -> void:
	if not alive or paused:
		return
	if abs(d.x) >= SWIPE_MIN and abs(d.x) > abs(d.y):
		_change_lane(1 if d.x > 0.0 else -1)
	elif d.y <= -SWIPE_MIN:
		_jump()
	elif d.y >= SWIPE_MIN:
		_slide()


func _change_lane(dir: int) -> void:
	lane = clampi(lane + dir, 0, 2)


func _jump() -> void:
	if jump_y <= 0.0 and slide_timer <= 0.0:
		y_vel = JUMP_VELOCITY
		jumps += 1
		_beep(440.0, 0.06)


func _slide() -> void:
	if jump_y <= 0.0 and slide_timer <= 0.0:
		slide_timer = SLIDE_TIME
		slides += 1


func _process(delta: float) -> void:
	_update_hud()
	if not alive or paused:
		return

	_fill_music()
	elapsed += delta
	fps_sum += Engine.get_frames_per_second()
	fps_samples += 1

	speed = minf(MAX_SPEED, START_SPEED + distance * 0.01)
	var step := speed * delta
	distance += step

	player.position.x = lerpf(player.position.x, LANES[lane], minf(1.0, LANE_LERP * delta))

	if jump_y > 0.0 or y_vel != 0.0:
		y_vel -= GRAVITY * delta
		jump_y += y_vel * delta
		if jump_y <= 0.0:
			jump_y = 0.0
			y_vel = 0.0

	if slide_timer > 0.0:
		slide_timer -= delta
	if magnet_timer > 0.0:
		magnet_timer -= delta

	var height := SLIDING_HEIGHT if slide_timer > 0.0 else STANDING_HEIGHT
	player.scale.y = height / STANDING_HEIGHT
	player.position.y = jump_y + height / 2.0

	_move_world(step, delta)

	if distance >= next_row_at:
		_spawn_row(-SPAWN_AHEAD)
		next_row_at = distance + maxf(6.0, 9.0 - distance / 150.0)

	_cull_and_collect()
	_check_obstacles()


func _update_hud() -> void:
	var shield_tag := "   Shield" if shield_charges > 0 else ""
	var magnet_tag := "   Magnet" if magnet_timer > 0.0 else ""
	hud.text = "Distance %d m   Coins %d   Speed %d%s%s" % [
		int(distance), coins, int(speed), shield_tag, magnet_tag,
	]


func _player_height() -> float:
	return STANDING_HEIGHT * player.scale.y


func _move_world(step: float, delta: float) -> void:
	for o in obstacles:
		o["node"].position.z += step
	for p in pickups:
		var n: Node3D = p["node"]
		n.position.z += step
		n.rotate_y(3.0 * delta)
		if p["kind"] == "coin" and magnet_timer > 0.0 and absf(n.position.z) <= MAGNET_RANGE:
			n.position.x = lerpf(n.position.x, player.position.x, minf(1.0, MAGNET_PULL * delta))
	for s in stripes:
		s.position.z += step
		if s.position.z > CULL_Z:
			s.position.z -= STRIPE_COUNT * STRIPE_SPACING


func _cull_and_collect() -> void:
	for i in range(obstacles.size() - 1, -1, -1):
		var o = obstacles[i]
		if o["node"].position.z > CULL_Z:
			o["node"].queue_free()
			obstacles.remove_at(i)

	var feet := jump_y
	var top := feet + _player_height()
	for i in range(pickups.size() - 1, -1, -1):
		var p = pickups[i]
		var n: Node3D = p["node"]
		if n.position.z > CULL_Z:
			n.queue_free()
			pickups.remove_at(i)
			continue
		var in_lane := absf(n.position.z) <= 0.9 and absf(n.position.x - player.position.x) <= 0.9
		var in_height := feet <= 1.2 and top >= 0.8
		if in_lane and in_height:
			_collect(p["kind"], n.position)
			n.queue_free()
			pickups.remove_at(i)


func _collect(kind: String, pos: Vector3) -> void:
	match kind:
		"coin":
			coins += 1
			_beep(880.0, 0.05)
			_burst(pos, Color(1.0, 0.85, 0.2))
		"shield":
			shield_charges = mini(MAX_SHIELD, shield_charges + 1)
			_beep(660.0, 0.12)
			_burst(pos, Color(0.7, 1.0, 1.0))
		"magnet":
			magnet_timer = MAGNET_TIME
			_beep(660.0, 0.12)
			_burst(pos, Color(0.2, 0.4, 1.0))


func _check_obstacles() -> void:
	var feet := jump_y
	var top := feet + _player_height()
	for i in range(obstacles.size() - 1, -1, -1):
		var o = obstacles[i]
		var n: Node3D = o["node"]
		if absf(n.position.z) > 0.9 or absf(n.position.x - player.position.x) > 0.9:
			continue
		var hit := false
		match o["kind"]:
			"wall":
				hit = true
			"hurdle":
				hit = feet < HURDLE_TOP
			"overhead":
				hit = top > OVERHEAD_BOTTOM
		if not hit:
			continue
		if shield_charges > 0:
			# The shield absorbs one hit and removes the obstacle that caused it.
			shield_charges -= 1
			shield_saves += 1
			_beep(330.0, 0.15)
			_burst(n.position, Color(0.7, 1.0, 1.0))
			n.queue_free()
			obstacles.remove_at(i)
			continue
		_end_run()
		return


func _spawn_row(z: float) -> void:
	# The clear lane moves at most one lane between rows, so the player can always reach it.
	var clear_lane := clampi(last_clear_lane + randi_range(-1, 1), 0, 2)
	last_clear_lane = clear_lane
	var kinds := ["wall", "hurdle", "overhead"]
	for l in 3:
		if l == clear_lane:
			if randf() < 0.7:
				for k in 3:
					_spawn_pickup(l, z - k * 1.2, "coin")
			continue
		if randf() < 0.6:
			_spawn_obstacle(l, z, kinds[randi() % kinds.size()])
	if randf() < POWERUP_CHANCE:
		var power := "shield" if randf() < 0.5 else "magnet"
		_spawn_pickup(clear_lane, z - 5.0, power)


func _spawn_obstacle(l: int, z: float, kind: String) -> void:
	var n := MeshInstance3D.new()
	var m := BoxMesh.new()
	var color := Color(0.9, 0.3, 0.2)
	match kind:
		"wall":
			m.size = Vector3(1.6, 2.2, 1.0)
			n.position.y = 1.1
		"hurdle":
			m.size = Vector3(1.6, 1.0, 1.0)
			color = Color(0.95, 0.7, 0.2)
			n.position.y = 0.5
		"overhead":
			m.size = Vector3(1.6, 0.9, 1.0)
			color = Color(0.6, 0.3, 0.9)
			n.position.y = 2.0
	n.mesh = m
	n.material_override = _material(color, true)
	n.position.x = LANES[l]
	n.position.z = z
	add_child(n)
	obstacles.append({"node": n, "kind": kind})


func _spawn_pickup(l: int, z: float, kind: String) -> void:
	var n := MeshInstance3D.new()
	var color := Color(1.0, 0.85, 0.2)
	if kind == "coin":
		var cyl := CylinderMesh.new()
		cyl.top_radius = 0.3
		cyl.bottom_radius = 0.3
		cyl.height = 0.08
		n.mesh = cyl
		n.rotation.x = PI / 2.0
	elif kind == "shield":
		var sph := SphereMesh.new()
		sph.radius = 0.35
		sph.height = 0.7
		n.mesh = sph
		color = Color(0.7, 1.0, 1.0)
	else:
		var box := BoxMesh.new()
		box.size = Vector3(0.6, 0.6, 0.6)
		n.mesh = box
		color = Color(0.2, 0.4, 1.0)
	n.material_override = _material(color, true)
	add_child(n)
	n.position = Vector3(LANES[l], 1.0, z)
	pickups.append({"node": n, "kind": kind})


func _end_run() -> void:
	alive = false
	var avg := (fps_sum / fps_samples) if fps_samples > 0 else 0.0
	var result := {
		"score": int(distance) + coins * 10,
		"distance": int(distance),
		"coins": coins,
		"duration": snappedf(elapsed, 0.1),
		"avgFps": snappedf(avg, 0.1),
		"jumps": jumps,
		"slides": slides,
		"shieldSaves": shield_saves,
		"skin": skin_key,
	}
	banner.text = "GAME OVER\nScore %d\nTap or press Enter to run again" % result["score"]
	_beep(110.0, 0.4)
	_burst(player.position, skin_color)
	BridgeConfig.report(result)


func _material(c: Color, glow: bool = false) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	if glow:
		m.emission_enabled = true
		m.emission = c
		m.emission_energy_multiplier = 0.6
	return m

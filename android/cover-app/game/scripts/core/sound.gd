class_name Sound
extends Node
# Generated sound effects for any game. Add one Sound node to a game, call beep().
# Everything is generated in code, so no audio files are needed.

const MIX_RATE := 22050.0

var enabled := true
var _playback: AudioStreamGeneratorPlayback


func _ready() -> void:
	var player := AudioStreamPlayer.new()
	var gen := AudioStreamGenerator.new()
	gen.mix_rate = MIX_RATE
	gen.buffer_length = 0.2
	player.stream = gen
	player.volume_db = -6.0
	add_child(player)
	player.play()
	_playback = player.get_stream_playback() as AudioStreamGeneratorPlayback


# Plays a sine tone. Skipped when sound is off or the buffer is full.
func beep(freq: float, seconds: float, volume: float = 0.15) -> void:
	if not enabled or _playback == null:
		return
	var frames := int(MIX_RATE * seconds)
	for i in frames:
		if not _playback.can_push_buffer(1):
			break
		var v := sin(TAU * freq * float(i) / MIX_RATE) * volume
		_playback.push_frame(Vector2(v, v))


# Short rising pair of tones, used for good results.
func success() -> void:
	beep(660.0, 0.08)
	beep(990.0, 0.12)


# Low tone, used for failures.
func fail() -> void:
	beep(220.0, 0.35)

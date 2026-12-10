class_name PuzzleRules
extends RefCounted
# Pure 2048 rules with a seeded generator. The game and its tests use this class.
# server/src/puzzle.js implements the same rules. Both must agree for the same seed and moves,
# which the shared fixture (tests/fixtures/puzzle_replay.json) checks.

const SIZE := 4
const CELLS := 16
const SPAWN_TWO_CHANCE := 0.9
const MASK32 := 0xFFFFFFFF
const TWO_POW_32 := 4294967296.0

var _rng := 1


# Seeds the generator. Zero is not allowed, so it becomes 1.
func seed_with(value: int) -> void:
	_rng = value & MASK32
	if _rng == 0:
		_rng = 1


# Marsaglia xorshift32, the same steps as xorshift32() in puzzle.js.
func next_u32() -> int:
	_rng = _rng ^ ((_rng << 13) & MASK32)
	_rng = _rng ^ (_rng >> 17)
	_rng = _rng ^ ((_rng << 5) & MASK32)
	_rng = _rng & MASK32
	return _rng


# Indices of one row or column, in the order tiles slide toward the edge.
static func line_indices(i: int, dir: Vector2i) -> Array[int]:
	var out: Array[int] = []
	var reverse := dir.x == 1 or dir.y == 1
	for k in SIZE:
		var pos := (SIZE - 1 - k) if reverse else k
		if dir.x != 0:
			out.append(i * SIZE + pos)
		else:
			out.append(pos * SIZE + i)
	return out


# Slides one line toward its start and merges equal neighbours once per move.
static func compress_merge(values: Array[int]) -> Dictionary:
	var tiles: Array[int] = []
	for v in values:
		if v != 0:
			tiles.append(v)
	var out: Array[int] = []
	var gained := 0
	var i := 0
	while i < tiles.size():
		if i + 1 < tiles.size() and tiles[i] == tiles[i + 1]:
			var merged: int = tiles[i] * 2
			out.append(merged)
			gained += merged
			i += 2
		else:
			out.append(tiles[i])
			i += 1
	while out.size() < SIZE:
		out.append(0)
	return {"values": out, "gained": gained}


# Returns {board, moved, gained}. The input board is not changed.
static func slide(board: Array[int], dir: Vector2i) -> Dictionary:
	var next: Array[int] = board.duplicate()
	var moved := false
	var gained := 0
	for i in SIZE:
		var idx := line_indices(i, dir)
		var line: Array[int] = []
		for k in idx:
			line.append(board[k])
		var res: Dictionary = compress_merge(line)
		var out: Array[int] = res["values"]
		for k in SIZE:
			if next[idx[k]] != out[k]:
				moved = true
			next[idx[k]] = out[k]
		gained += int(res["gained"])
	return {"board": next, "moved": moved, "gained": gained}


# Adds one tile to a random empty cell. Draws in the same order as spawn() in puzzle.js.
func spawn(board: Array[int]) -> void:
	var empty: Array[int] = []
	for i in board.size():
		if board[i] == 0:
			empty.append(i)
	if empty.is_empty():
		return
	var cell: int = empty[next_u32() % empty.size()]
	board[cell] = 2 if (float(next_u32()) / TWO_POW_32) < SPAWN_TWO_CHANCE else 4


static func any_move_possible(board: Array[int]) -> bool:
	for i in board.size():
		if board[i] == 0:
			return true
	for r in SIZE:
		for c in SIZE:
			var v: int = board[r * SIZE + c]
			if c + 1 < SIZE and board[r * SIZE + c + 1] == v:
				return true
			if r + 1 < SIZE and board[(r + 1) * SIZE + c] == v:
				return true
	return false


static func empty_board() -> Array[int]:
	var b: Array[int] = []
	b.resize(CELLS)
	b.fill(0)
	return b

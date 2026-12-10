extends Control
# MY-APP Chess: you play White against the computer.
# Rules: all piece moves, castling, en passant, promotion to any piece, check, checkmate,
# stalemate, the 50-move rule, threefold repetition, and draws by insufficient material
# (bare kings, one minor piece, or bishops of one colour on each side).
# Buttons: Undo takes back your last move and the computer's reply. Resign ends the game.
# Score: win 1000 plus up to 100 for winning in few moves, draw 300, loss or resignation 100.
# Undone moves still count toward the speed bonus, so undo cannot raise the score.
# The server caps chess scores at 1100.

const EMPTY := 0
const PAWN := 1
const KNIGHT := 2
const BISHOP := 3
const ROOK := 4
const QUEEN := 5
const KING := 6
const WHITE := 1
const BLACK := -1

const CASTLE_WK := 1
const CASTLE_WQ := 2
const CASTLE_BK := 4
const CASTLE_BQ := 8
const CASTLE_ALL := 15

const VALUES := [0, 100, 320, 330, 500, 900, 0]
const PROMO_ORDER := [QUEEN, ROOK, BISHOP, KNIGHT]
const PROMO_LETTERS := ["Q", "R", "B", "N"]
const KNIGHT_STEPS := [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]
const KING_STEPS := [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]
const BISHOP_DIRS := [[1, 1], [1, -1], [-1, 1], [-1, -1]]
const ROOK_DIRS := [[1, 0], [-1, 0], [0, 1], [0, -1]]

# The computer searches up to this many moves ahead, and stops early when its time budget runs out.
const AI_MAX_DEPTH := 3
const AI_TIME_BUDGET_MS := 1500
const MATE_SCORE := 100000.0
const AI_DELAY := 0.35
const FIFTY_MOVE_HALFMOVES := 100
const REPEAT_LIMIT := 3
const WIN_BASE := 1000
const WIN_SPEED_BONUS_MAX := 100
const DRAW_SCORE := 300
const LOSS_SCORE := 100
const DRAW_REASON := {
	"stalemate": "No legal moves",
	"insufficient": "Not enough pieces to checkmate",
	"fifty": "Fifty moves without a capture or pawn move",
	"repetition": "The same position three times",
}

const COLOR_LIGHT := Color(0.87, 0.85, 0.78)
const COLOR_DARK := Color(0.45, 0.55, 0.4)
const COLOR_BG := Color(0.07, 0.08, 0.12)
const COLOR_SELECTED := Color(0.95, 0.85, 0.3, 0.7)
const COLOR_LAST := Color(0.6, 0.75, 0.95, 0.55)
const COLOR_TARGET := Color(0.2, 0.7, 0.35, 0.75)
const COLOR_TEXT := Color(1, 1, 1)
const COLOR_BUTTON := Color(0.2, 0.26, 0.4)
const COLOR_BUTTON_OFF := Color(0.12, 0.14, 0.2)
const COLOR_RESIGN := Color(0.45, 0.18, 0.18)

var sound: Sound
var skin_key := "default"
var state: Dictionary = {}
var history: Array[String] = []
var history_snapshots: Array = []    # {state, last_from, last_to, history_len} before each human move
var selected := -1
var targets: Array[int] = []
var pending_promo: Array = []        # legal promotion moves waiting for the player's choice
var last_from := -1
var last_to := -1
var human_moves := 0                 # every human move this game, including undone ones
var ai_timer := 0.0
var ai_pending := false
var ai_budget_ms := AI_TIME_BUDGET_MS   # tests may lower this
var elapsed := 0.0
var fps_sum := 0.0
var fps_samples := 0
var playing := false
var banner := ""
var status_line := ""
var _deadline_ms := 0
var _aborted := false
var _nodes := 0


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP
	sound = Sound.new()
	add_child(sound)
	var cfg := BridgeConfig.load()
	skin_key = str(cfg.get("skinKey", "default"))
	sound.enabled = bool(cfg.get("sfx", true))
	state = _initial_state()
	banner = "MY-APP Chess\n\nTap to start\n\nYou play White. Tap a piece, then a green square."
	queue_redraw()


# ---------- board helpers ----------

func _color_of(p: int) -> int:
	if p > 0:
		return WHITE
	if p < 0:
		return BLACK
	return 0


func _initial_state() -> Dictionary:
	var b: Array[int] = []
	b.resize(64)
	b.fill(EMPTY)
	var back := [ROOK, KNIGHT, BISHOP, QUEEN, KING, BISHOP, KNIGHT, ROOK]
	for f in 8:
		b[f] = back[f]
		b[8 + f] = PAWN
		b[48 + f] = -PAWN
		b[56 + f] = -back[f]
	return {"board": b, "turn": WHITE, "castle": CASTLE_ALL, "ep": -1, "half": 0}


func _in_bounds(r: int, f: int) -> bool:
	return r >= 0 and r < 8 and f >= 0 and f < 8


func _square_colour(sq: int) -> int:
	return ((sq >> 3) + (sq & 7)) % 2


func _is_attacked(b: Array, sq: int, by: int) -> bool:
	var r := sq >> 3
	var f := sq & 7
	# Pawns of colour 'by' attack diagonally forward, so they stand one rank behind sq.
	var pr := r - by
	for df in [-1, 1]:
		if _in_bounds(pr, f + df) and b[pr * 8 + f + df] == by * PAWN:
			return true
	for s in KNIGHT_STEPS:
		var nr: int = r + s[0]
		var nf: int = f + s[1]
		if _in_bounds(nr, nf) and b[nr * 8 + nf] == by * KNIGHT:
			return true
	for s in KING_STEPS:
		var kr: int = r + s[0]
		var kf: int = f + s[1]
		if _in_bounds(kr, kf) and b[kr * 8 + kf] == by * KING:
			return true
	for d in ROOK_DIRS:
		if _ray_hits(b, r, f, d, by * ROOK, by * QUEEN):
			return true
	for d in BISHOP_DIRS:
		if _ray_hits(b, r, f, d, by * BISHOP, by * QUEEN):
			return true
	return false


func _ray_hits(b: Array, r: int, f: int, d: Array, piece_a: int, piece_b: int) -> bool:
	var k := 1
	while true:
		var nr: int = r + d[0] * k
		var nf: int = f + d[1] * k
		if not _in_bounds(nr, nf):
			return false
		var p: int = b[nr * 8 + nf]
		if p != EMPTY:
			return p == piece_a or p == piece_b
		k += 1
	return false


func _in_check(b: Array, color: int) -> bool:
	var king_sq := -1
	for sq in 64:
		if b[sq] == color * KING:
			king_sq = sq
			break
	if king_sq == -1:
		return false
	return _is_attacked(b, king_sq, -color)


func _mv(from: int, to: int, promo: int = 0, ep: bool = false, castle: bool = false) -> Dictionary:
	return {"from": from, "to": to, "promo": promo, "ep": ep, "castle": castle}


# ---------- move generation ----------

func _pseudo_moves(st: Dictionary) -> Array:
	var b: Array = st["board"]
	var turn: int = st["turn"]
	var out: Array = []
	for sq in 64:
		var p: int = b[sq]
		if p == EMPTY or _color_of(p) != turn:
			continue
		match absi(p):
			PAWN:
				_pawn_moves(out, st, sq)
			KNIGHT:
				_step_moves(out, b, sq, KNIGHT_STEPS, turn)
			BISHOP:
				_slide_moves(out, b, sq, BISHOP_DIRS, turn)
			ROOK:
				_slide_moves(out, b, sq, ROOK_DIRS, turn)
			QUEEN:
				_slide_moves(out, b, sq, BISHOP_DIRS, turn)
				_slide_moves(out, b, sq, ROOK_DIRS, turn)
			KING:
				_step_moves(out, b, sq, KING_STEPS, turn)
				_castle_moves(out, st)
	return out


func _pawn_moves(out: Array, st: Dictionary, sq: int) -> void:
	var b: Array = st["board"]
	var turn: int = st["turn"]
	var r := sq >> 3
	var f := sq & 7
	var nr := r + turn
	var start_rank := 1 if turn == WHITE else 6
	var promo_rank := 7 if turn == WHITE else 0
	if not _in_bounds(nr, f):
		return
	var one := nr * 8 + f
	if b[one] == EMPTY:
		_add_pawn(out, sq, one, nr == promo_rank)
		var two := (r + 2 * turn) * 8 + f
		if r == start_rank and b[two] == EMPTY:
			out.append(_mv(sq, two))
	for df in [-1, 1]:
		var nf: int = f + df
		if not _in_bounds(nr, nf):
			continue
		var t := nr * 8 + nf
		var target: int = b[t]
		if target != EMPTY and _color_of(target) == -turn:
			_add_pawn(out, sq, t, nr == promo_rank)
		elif t == st["ep"]:
			out.append(_mv(sq, t, 0, true))


# A promotion produces four moves, one for each piece the player may choose.
func _add_pawn(out: Array, from: int, to: int, promotes: bool) -> void:
	if promotes:
		for promo in PROMO_ORDER:
			out.append(_mv(from, to, promo))
	else:
		out.append(_mv(from, to))


func _step_moves(out: Array, b: Array, sq: int, steps: Array, turn: int) -> void:
	var r := sq >> 3
	var f := sq & 7
	for s in steps:
		var nr: int = r + s[0]
		var nf: int = f + s[1]
		if not _in_bounds(nr, nf):
			continue
		var t := nr * 8 + nf
		if b[t] == EMPTY or _color_of(b[t]) != turn:
			out.append(_mv(sq, t))


func _slide_moves(out: Array, b: Array, sq: int, dirs: Array, turn: int) -> void:
	var r := sq >> 3
	var f := sq & 7
	for d in dirs:
		var k := 1
		while true:
			var nr: int = r + d[0] * k
			var nf: int = f + d[1] * k
			if not _in_bounds(nr, nf):
				break
			var t := nr * 8 + nf
			if b[t] == EMPTY:
				out.append(_mv(sq, t))
			else:
				if _color_of(b[t]) != turn:
					out.append(_mv(sq, t))
				break
			k += 1


func _castle_moves(out: Array, st: Dictionary) -> void:
	var b: Array = st["board"]
	var turn: int = st["turn"]
	var rights: int = st["castle"]
	var home := 4 if turn == WHITE else 60
	if b[home] != turn * KING or _is_attacked(b, home, -turn):
		return
	var k_bit := CASTLE_WK if turn == WHITE else CASTLE_BK
	var q_bit := CASTLE_WQ if turn == WHITE else CASTLE_BQ
	if (rights & k_bit) != 0 and b[home + 1] == EMPTY and b[home + 2] == EMPTY and b[home + 3] == turn * ROOK:
		if not _is_attacked(b, home + 1, -turn) and not _is_attacked(b, home + 2, -turn):
			out.append(_mv(home, home + 2, 0, false, true))
	if (rights & q_bit) != 0 and b[home - 1] == EMPTY and b[home - 2] == EMPTY and b[home - 3] == EMPTY and b[home - 4] == turn * ROOK:
		if not _is_attacked(b, home - 1, -turn) and not _is_attacked(b, home - 2, -turn):
			out.append(_mv(home, home - 2, 0, false, true))


func _legal_moves(st: Dictionary) -> Array:
	var out: Array = []
	var turn: int = st["turn"]
	for m in _pseudo_moves(st):
		var nxt := _apply(st, m)
		if not _in_check(nxt["board"], turn):
			out.append(m)
	return out


# ---------- applying moves ----------

func _apply(st: Dictionary, m: Dictionary) -> Dictionary:
	var b: Array[int] = []
	b.assign(st["board"])
	var turn: int = st["turn"]
	var piece: int = b[m["from"]]
	var captured: int = b[m["to"]]
	var rights: int = st["castle"]

	b[m["from"]] = EMPTY
	b[m["to"]] = (m["promo"] * turn) if m["promo"] != 0 else piece
	if m["ep"]:
		b[m["to"] - turn * 8] = EMPTY
	if m["castle"]:
		if m["to"] > m["from"]:
			b[m["from"] + 3] = EMPTY
			b[m["from"] + 1] = turn * ROOK
		else:
			b[m["from"] - 4] = EMPTY
			b[m["from"] - 1] = turn * ROOK

	if absi(piece) == KING:
		var lost := (CASTLE_WK | CASTLE_WQ) if turn == WHITE else (CASTLE_BK | CASTLE_BQ)
		rights &= ~lost
	for corner_info in [[0, CASTLE_WQ], [7, CASTLE_WK], [56, CASTLE_BQ], [63, CASTLE_BK]]:
		if m["from"] == corner_info[0] or m["to"] == corner_info[0]:
			rights &= ~corner_info[1]

	var ep := -1
	if absi(piece) == PAWN and absi(m["to"] - m["from"]) == 16:
		ep = (m["from"] + m["to"]) / 2
	var half := 0 if (absi(piece) == PAWN or captured != EMPTY) else int(st["half"]) + 1
	return {"board": b, "turn": -turn, "castle": rights, "ep": ep, "half": half}


func _position_key(st: Dictionary) -> String:
	return "%s|%d|%d|%d" % [str(st["board"]), st["turn"], st["castle"], st["ep"]]


func _repeat_count(key: String) -> int:
	var n := 0
	for k in history:
		if k == key:
			n += 1
	return n


# True when neither side can possibly checkmate (FIDE 5.2.2): bare kings, one minor piece,
# or one bishop each on squares of the same colour. Any pawn, rook or queen rules it out.
func _insufficient_material(b: Array) -> bool:
	var knights := 0
	var bishop_colours: Array[int] = []
	var bishop_sides: Array[int] = []
	for sq in 64:
		var p: int = b[sq]
		if p == EMPTY or absi(p) == KING:
			continue
		match absi(p):
			PAWN, ROOK, QUEEN:
				return false
			KNIGHT:
				knights += 1
			BISHOP:
				bishop_colours.append(_square_colour(sq))
				bishop_sides.append(_color_of(p))
	var minors := knights + bishop_colours.size()
	if minors <= 1:
		return true
	if knights == 0 and bishop_colours.size() == 2 and bishop_sides[0] != bishop_sides[1] \
			and bishop_colours[0] == bishop_colours[1]:
		return true
	return false


# Returns "" while the game goes on. Otherwise: "white" or "black" (the checkmated side's
# opponent wins), or a draw reason from DRAW_REASON.
func _game_result(st: Dictionary) -> String:
	var moves := _legal_moves(st)
	if moves.is_empty():
		if _in_check(st["board"], st["turn"]):
			return "black" if st["turn"] == WHITE else "white"
		return "stalemate"
	if _insufficient_material(st["board"]):
		return "insufficient"
	if int(st["half"]) >= FIFTY_MOVE_HALFMOVES:
		return "fifty"
	if _repeat_count(_position_key(st)) >= REPEAT_LIMIT:
		return "repetition"
	return ""


# ---------- computer opponent ----------

# Material plus a small bonus for central knights and centre pawns. From White's point of view.
func _evaluate(b: Array) -> float:
	var score := 0.0
	for sq in 64:
		var p: int = b[sq]
		if p == EMPTY:
			continue
		var kind := absi(p)
		var c := _color_of(p)
		var r := sq >> 3
		var f := sq & 7
		var centre := (3.5 - absf(f - 3.5)) + (3.5 - absf(r - 3.5))
		var bonus := 0.0
		if kind == KNIGHT:
			bonus = centre * 4.0
		elif kind == PAWN:
			var advance := r if c == WHITE else 7 - r
			bonus = advance * 3.0 + centre * 2.0
		score += c * (VALUES[kind] + bonus)
	return score


func _is_capture(st: Dictionary, m: Dictionary) -> bool:
	return m["ep"] or m["promo"] != 0 or st["board"][m["to"]] != EMPTY


# Searching only captures and promotions after the main depth ends. This stops the search
# from cutting off in the middle of an exchange. Each step removes material, so it always ends.
func _quiesce(st: Dictionary, alpha_in: float, beta: float) -> float:
	if _aborted:
		return 0.0
	_nodes += 1
	if (_nodes & 255) == 0 and Time.get_ticks_msec() > _deadline_ms:
		_aborted = true
		return 0.0
	var alpha := alpha_in
	var stand: float = _evaluate(st["board"]) * st["turn"]
	if stand >= beta:
		return stand
	if stand > alpha:
		alpha = stand
	for m in _legal_moves(st):
		if not _is_capture(st, m):
			continue
		var val := -_quiesce(_apply(st, m), -beta, -alpha)
		if _aborted:
			return 0.0
		if val >= beta:
			return val
		if val > alpha:
			alpha = val
	return alpha


# Negamax with alpha-beta, from the side to move's point of view. Depth counts plies that
# remain. A check never extends the search, so a run of checks cannot make it unbounded.
func _search(st: Dictionary, depth: int, alpha_in: float, beta_in: float) -> float:
	if _aborted:
		return 0.0
	_nodes += 1
	if (_nodes & 255) == 0 and Time.get_ticks_msec() > _deadline_ms:
		_aborted = true
		return 0.0
	var alpha := alpha_in
	var moves := _legal_moves(st)
	if moves.is_empty():
		if _in_check(st["board"], st["turn"]):
			return -MATE_SCORE - depth
		return 0.0
	if _insufficient_material(st["board"]) or int(st["half"]) >= FIFTY_MOVE_HALFMOVES:
		return 0.0
	if depth <= 0:
		return _quiesce(st, alpha, beta_in)
	var best := -INF
	for m in _order(moves, st["board"]):
		var val := -_search(_apply(st, m), depth - 1, -beta_in, -alpha)
		if _aborted:
			return 0.0
		if val > best:
			best = val
		if val > alpha:
			alpha = val
		if alpha >= beta_in:
			break
	return best


# Captures of valuable pieces first, which makes alpha-beta prune much more.
func _order(moves: Array, b: Array) -> Array:
	var scored: Array = []
	for m in moves:
		var s := 0.0
		if m["promo"] != 0:
			s += VALUES[m["promo"]]
		var victim: int = b[m["to"]]
		if victim != EMPTY:
			s += VALUES[absi(victim)] * 10.0 - VALUES[absi(b[m["from"]])]
		scored.append([s, m])
	scored.sort_custom(func(x, y): return x[0] > y[0])
	var out: Array = []
	for pair in scored:
		out.append(pair[1])
	return out


# Iterative deepening: searches one more move ahead while time remains. If the budget runs
# out, the answer from the last finished depth is used. This keeps the wait bounded on slow phones.
func _choose_ai_move(st: Dictionary) -> Dictionary:
	var root := _legal_moves(st)
	root.shuffle()                       # varies play between games when scores tie
	var best: Dictionary = root[0]
	_deadline_ms = Time.get_ticks_msec() + ai_budget_ms
	_aborted = false
	_nodes = 0
	for depth in range(1, AI_MAX_DEPTH + 1):
		var scored: Array = []
		var alpha := -INF
		for m in root:
			var val := -_search(_apply(st, m), depth - 1, -INF, -alpha)
			if _aborted:
				break
			scored.append([val, m])
			if val > alpha:
				alpha = val
		if _aborted:
			break
		scored.sort_custom(func(x, y): return x[0] > y[0])
		best = scored[0][1]
		root = []
		for pair in scored:
			root.append(pair[1])
		if absf(float(scored[0][0])) > MATE_SCORE * 0.5:
			break                        # a forced mate is found, deeper search will not change it
	return best


# ---------- game flow ----------

func _start() -> void:
	state = _initial_state()
	history.clear()
	history.append(_position_key(state))
	history_snapshots.clear()
	pending_promo = []
	_clear_selection()
	last_from = -1
	last_to = -1
	human_moves = 0
	ai_pending = false
	elapsed = 0.0
	fps_sum = 0.0
	fps_samples = 0
	playing = true
	banner = ""
	status_line = "Your move"
	queue_redraw()


func _clear_selection() -> void:
	selected = -1
	targets.clear()


func _play(m: Dictionary) -> void:
	state = _apply(state, m)
	last_from = m["from"]
	last_to = m["to"]
	history.append(_position_key(state))
	_clear_selection()
	var result := _game_result(state)
	if result != "":
		_end(result)
	elif state["turn"] == BLACK:
		ai_pending = true
		ai_timer = AI_DELAY
		status_line = "Computer is thinking..."
	else:
		status_line = "Check! Your move" if _in_check(state["board"], WHITE) else "Your move"


func _end(result: String) -> void:
	playing = false
	ai_pending = false
	pending_promo = []
	_clear_selection()
	var score := LOSS_SCORE
	match result:
		"white":
			score = WIN_BASE + clampi(WIN_SPEED_BONUS_MAX - human_moves, 0, WIN_SPEED_BONUS_MAX)
			banner = "Checkmate. You win!"
			sound.success()
		"black":
			banner = "Checkmate. The computer wins."
			sound.fail()
		"resign":
			banner = "You resigned.\n\nThe computer wins."
			sound.fail()
		_:
			score = DRAW_SCORE
			banner = "Draw\n\n%s" % DRAW_REASON.get(result, "")
			sound.beep(440.0, 0.2)
	var avg_fps := (fps_sum / fps_samples) if fps_samples > 0 else 0.0
	banner += "\n\nScore %d\n%d of your moves\n\nTap to play again" % [score, human_moves]
	BridgeConfig.report(BridgeConfig.result(score, skin_key, 0, 0, elapsed, avg_fps))


func _make_human_move(m: Dictionary) -> void:
	history_snapshots.append({
		"state": state.duplicate(true),
		"last_from": last_from,
		"last_to": last_to,
		"history_len": history.size(),
	})
	human_moves += 1
	sound.beep(560.0, 0.06, 0.1)
	_play(m)


func _try_human_move(to: int) -> void:
	var options: Array = []
	for m in _legal_moves(state):
		if m["from"] == selected and m["to"] == to:
			options.append(m)
	if options.is_empty():
		return
	if options.size() > 1:
		pending_promo = options
		_clear_selection()
		status_line = "Choose a piece to promote to"
		return
	_make_human_move(options[0])


func _choose_promotion(pos: Vector2) -> void:
	for i in PROMO_ORDER.size():
		if _promo_rect(i).has_point(pos):
			for m in pending_promo:
				if m["promo"] == PROMO_ORDER[i]:
					pending_promo = []
					_make_human_move(m)
					break
			queue_redraw()
			return
	# Tapping outside the choices cancels the promotion.
	pending_promo = []
	status_line = "Your move"
	queue_redraw()


func _can_undo() -> bool:
	return playing and not ai_pending and state["turn"] == WHITE and not history_snapshots.is_empty()


# Takes back the last human move and the computer's reply, so it is your turn again.
func _undo() -> void:
	if not _can_undo():
		return
	var snap: Dictionary = history_snapshots.pop_back()
	state = snap["state"]
	last_from = snap["last_from"]
	last_to = snap["last_to"]
	history.resize(snap["history_len"])
	pending_promo = []
	_clear_selection()
	status_line = "Your move"
	queue_redraw()


func _resign() -> void:
	if playing:
		_end("resign")


func _on_square(sq: int) -> void:
	if sq < 0 or state["turn"] != WHITE or ai_pending:
		_clear_selection()
		queue_redraw()
		return
	if selected != -1 and targets.has(sq):
		_try_human_move(sq)
		queue_redraw()
		return
	var p: int = state["board"][sq]
	if p != EMPTY and _color_of(p) == WHITE:
		selected = sq
		targets.clear()
		for m in _legal_moves(state):
			if m["from"] == sq and not targets.has(m["to"]):
				targets.append(m["to"])
	else:
		_clear_selection()
	queue_redraw()


func _gui_input(event: InputEvent) -> void:
	if not (event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and event.pressed):
		return
	if not playing:
		_start()
		return
	var pos: Vector2 = event.position
	if not pending_promo.is_empty():
		_choose_promotion(pos)
		return
	var button := _button_at(pos)
	if button == 0:
		_undo()
	elif button == 1:
		_resign()
	else:
		_on_square(_square_at(pos))


func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("ui_accept") and not playing:
		_start()


func _process(delta: float) -> void:
	if not playing:
		return
	elapsed += delta
	fps_sum += Engine.get_frames_per_second()
	fps_samples += 1
	if ai_pending:
		ai_timer -= delta
		if ai_timer <= 0.0:
			ai_pending = false
			sound.beep(330.0, 0.05, 0.08)
			_play(_choose_ai_move(state))
	queue_redraw()


# ---------- layout and drawing ----------

func _board_px() -> float:
	return minf(size.x - 32.0, 640.0)


func _square_px() -> float:
	return _board_px() / 8.0


func _board_origin() -> Vector2:
	return Vector2((size.x - _board_px()) * 0.5, size.y * 0.16)


func _square_rect(sq: int) -> Rect2:
	var rank := sq >> 3
	var file := sq & 7
	var col := file
	var row := 7 - rank
	return Rect2(_board_origin() + Vector2(col, row) * _square_px(), Vector2.ONE * _square_px())


func _square_at(pos: Vector2) -> int:
	var local := pos - _board_origin()
	var s := _square_px()
	if local.x < 0.0 or local.y < 0.0 or local.x >= s * 8.0 or local.y >= s * 8.0:
		return -1
	var col := int(local.x / s)
	var row := int(local.y / s)
	return (7 - row) * 8 + col


# Undo and Resign sit under the board.
func _button_rect(i: int) -> Rect2:
	var bw := 200.0
	var gap := 40.0
	var y := _board_origin().y + _board_px() + 36.0
	var x := (size.x - (2.0 * bw + gap)) * 0.5 + i * (bw + gap)
	return Rect2(x, y, bw, 72.0)


func _button_at(pos: Vector2) -> int:
	for i in 2:
		if _button_rect(i).has_point(pos):
			return i
	return -1


# The four promotion choices sit in a row at the centre of the board.
func _promo_rect(i: int) -> Rect2:
	var sq := _square_px()
	var mid := _board_origin() + Vector2.ONE * (_board_px() * 0.5)
	return Rect2(mid.x - sq * 2.0 + i * sq, mid.y - sq * 0.5, sq, sq)


func _draw() -> void:
	draw_rect(Rect2(Vector2.ZERO, size), COLOR_BG)
	var font := ThemeDB.fallback_font
	var w := size.x
	var h := size.y

	# Status line above the board.
	if playing:
		draw_string(font, Vector2(0, _board_origin().y - 24.0), status_line,
			HORIZONTAL_ALIGNMENT_CENTER, w, 30, COLOR_TEXT)

	var board: Array = state["board"]
	for sq in 64:
		var rect := _square_rect(sq)
		var dark := _square_colour(sq) == 0
		draw_rect(rect, COLOR_DARK if dark else COLOR_LIGHT)
		if sq == last_from or sq == last_to:
			draw_rect(rect, COLOR_LAST)
		if sq == selected:
			draw_rect(rect, COLOR_SELECTED)
		if targets.has(sq):
			draw_circle(rect.get_center(), _square_px() * 0.16, COLOR_TARGET)

	var fsize := int(_square_px() * 0.62)
	for sq in 64:
		var p: int = board[sq]
		if p == EMPTY:
			continue
		var rect := _square_rect(sq)
		var glyph: String = ["", "P", "N", "B", "R", "Q", "K"][absi(p)]
		var base := rect.position + Vector2(0, _square_px() * 0.74)
		var white_piece := p > 0
		var fill := COLOR_TEXT if white_piece else Color(0.06, 0.06, 0.08)
		var shadow := Color(0, 0, 0, 0.85) if white_piece else Color(1, 1, 1, 0.35)
		draw_string(font, base + Vector2(2, 2), glyph, HORIZONTAL_ALIGNMENT_CENTER, _square_px(), fsize, shadow)
		draw_string(font, base, glyph, HORIZONTAL_ALIGNMENT_CENTER, _square_px(), fsize, fill)

	if playing and _in_check(board, state["turn"]):
		for sq in 64:
			if board[sq] == state["turn"] * KING:
				draw_rect(_square_rect(sq), Color(0.9, 0.15, 0.15, 0.6))

	if playing:
		var labels := ["Undo", "Resign"]
		for i in 2:
			var r := _button_rect(i)
			var colour := COLOR_RESIGN if i == 1 else COLOR_BUTTON
			if i == 0 and not _can_undo():
				colour = COLOR_BUTTON_OFF
			draw_rect(r, colour)
			draw_string(font, r.position + Vector2(0, r.size.y * 0.66), labels[i],
				HORIZONTAL_ALIGNMENT_CENTER, r.size.x, 32, COLOR_TEXT)

	if not pending_promo.is_empty():
		draw_rect(Rect2(0, 0, w, h), Color(0, 0, 0, 0.4))
		for i in PROMO_ORDER.size():
			var pr := _promo_rect(i)
			draw_rect(pr, Color(0.93, 0.93, 0.93))
			draw_string(font, pr.position + Vector2(0, pr.size.y * 0.7), PROMO_LETTERS[i],
				HORIZONTAL_ALIGNMENT_CENTER, pr.size.x, int(_square_px() * 0.6), Color(0.06, 0.06, 0.08))

	if banner != "":
		draw_rect(Rect2(0, 0, w, h), Color(0, 0, 0, 0.6))
		var y := h * 0.3
		for line in banner.split("\n"):
			draw_string(font, Vector2(0, y), line, HORIZONTAL_ALIGNMENT_CENTER, w, 34, COLOR_TEXT)
			y += 46.0

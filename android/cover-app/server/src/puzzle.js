// Replay check for Puzzle. The game is deterministic: a seeded xorshift32 generator decides
// every tile spawn. A client sends the seed and its moves ("L", "R", "U", "D"), and the
// server replays them. That makes the score exact, not just a plausibility bound.
// This file must stay in step with game/scripts/gameplay/puzzle_main.gd and with
// game/scripts/gameplay/puzzle_rules.gd. The shared fixture in test/fixtures checks that.

export const PUZZLE_SIZE = 4;
export const MAX_REPLAY_MOVES = 5000;
export const SPAWN_TWO_CHANCE = 0.9;
const CELLS = PUZZLE_SIZE * PUZZLE_SIZE;
const TWO_POW_32 = 4294967296;

/** Marsaglia xorshift32. Returns an unsigned 32-bit integer on each call. */
export function xorshift32(seed) {
  let x = seed >>> 0;
  return () => {
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    return x;
  };
}

/** Indices of one row or column, in the order tiles slide toward the edge. */
function lineIndices(i, dir) {
  const reverse = dir === "R" || dir === "D";
  const horizontal = dir === "L" || dir === "R";
  const out = [];
  for (let k = 0; k < PUZZLE_SIZE; k++) {
    const pos = reverse ? PUZZLE_SIZE - 1 - k : k;
    out.push(horizontal ? i * PUZZLE_SIZE + pos : pos * PUZZLE_SIZE + i);
  }
  return out;
}

/** Slides one line toward its start and merges equal neighbours once per move. */
function compressMerge(values) {
  const tiles = values.filter((v) => v !== 0);
  const out = [];
  let gained = 0;
  for (let i = 0; i < tiles.length; ) {
    if (i + 1 < tiles.length && tiles[i] === tiles[i + 1]) {
      const merged = tiles[i] * 2;
      out.push(merged);
      gained += merged;
      i += 2;
    } else {
      out.push(tiles[i]);
      i += 1;
    }
  }
  while (out.length < PUZZLE_SIZE) out.push(0);
  return { values: out, gained };
}

/** Returns the board after one slide, and whether anything moved. Does not mutate the input. */
export function slide(board, dir) {
  const next = board.slice();
  let moved = false;
  let gained = 0;
  for (let i = 0; i < PUZZLE_SIZE; i++) {
    const idx = lineIndices(i, dir);
    const res = compressMerge(idx.map((k) => board[k]));
    for (let k = 0; k < PUZZLE_SIZE; k++) {
      if (next[idx[k]] !== res.values[k]) moved = true;
      next[idx[k]] = res.values[k];
    }
    gained += res.gained;
  }
  return { board: next, moved, gained };
}

/** Adds one tile in an empty cell. Draws from the generator in the same order as the game. */
export function spawn(board, rng) {
  const empty = [];
  for (let i = 0; i < CELLS; i++) if (board[i] === 0) empty.push(i);
  if (empty.length === 0) return;
  const cell = empty[rng() % empty.length];
  board[cell] = rng() / TWO_POW_32 < SPAWN_TWO_CHANCE ? 2 : 4;
}

export function anyMovePossible(board) {
  for (let i = 0; i < CELLS; i++) if (board[i] === 0) return true;
  for (let r = 0; r < PUZZLE_SIZE; r++) {
    for (let c = 0; c < PUZZLE_SIZE; c++) {
      const v = board[r * PUZZLE_SIZE + c];
      if (c + 1 < PUZZLE_SIZE && board[r * PUZZLE_SIZE + c + 1] === v) return true;
      if (r + 1 < PUZZLE_SIZE && board[(r + 1) * PUZZLE_SIZE + c] === v) return true;
    }
  }
  return false;
}

/**
 * Replays a finished run. Returns { ok: true, score } when every move changes the board,
 * the game ends exactly at the last move, and the game really is over at that point.
 */
export function replayPuzzle(replay) {
  if (!replay || typeof replay !== "object") return { ok: false, error: "puzzle runs need a replay" };
  const { seed, moves } = replay;
  if (!Number.isInteger(seed) || seed < 1 || seed > 0xffffffff) {
    return { ok: false, error: "replay seed is out of range" };
  }
  if (typeof moves !== "string" || moves.length === 0 || moves.length > MAX_REPLAY_MOVES) {
    return { ok: false, error: "replay moves must be 1 to 5000 characters" };
  }
  if (!/^[LRUD]+$/.test(moves)) return { ok: false, error: "replay moves must be L, R, U or D" };

  const rng = xorshift32(seed);
  let board = new Array(CELLS).fill(0);
  spawn(board, rng);
  spawn(board, rng);
  let score = 0;
  for (let n = 0; n < moves.length; n++) {
    const res = slide(board, moves[n]);
    if (!res.moved) return { ok: false, error: `replay move ${n + 1} does not change the board` };
    board = res.board;
    score += res.gained;
    spawn(board, rng);
    if (!anyMovePossible(board) && n < moves.length - 1) {
      return { ok: false, error: "replay continues after the game is over" };
    }
  }
  if (anyMovePossible(board)) return { ok: false, error: "replay does not end in a finished game" };
  return { ok: true, score, moveCount: moves.length };
}

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { replayPuzzle } from "../src/puzzle.js";
import { validateScore } from "../src/rules.js";

// Written by the game's make_puzzle_fixture.gd. The game tests replay the same file with the
// game's own rules, so a match here means the two implementations agree.
const fixture = JSON.parse(readFileSync(fileURLToPath(new URL("./fixtures/puzzle_replay.json", import.meta.url)), "utf8"));
const NOW = 1_765_333_200_000;

test("server replays the game's fixture to the same score", () => {
  const r = replayPuzzle({ seed: fixture.seed, moves: fixture.moves });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.score, fixture.score);
});

test("server accepts the fixture as a full puzzle score and rejects a wrong score", () => {
  const body = {
    gameId: "puzzle", score: fixture.score, distanceM: 0, coins: 0,
    durationSec: fixture.moves.length / 4, createdAtMs: NOW,
    replay: { seed: fixture.seed, moves: fixture.moves },
  };
  assert.equal(validateScore(body, NOW).ok, true);
  assert.equal(validateScore({ ...body, score: fixture.score + 4 }, NOW).ok, false);
});

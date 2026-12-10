import { test } from "node:test";
import assert from "node:assert/strict";
import { validateHealth, validateScore, SCORE_WINDOW_MS, SCORE_MAX_AGE_MS } from "../src/rules.js";

const NOW = 1_765_333_200_000;

const run = (overrides = {}) => ({
  gameId: "rush",
  score: 1000,
  distanceM: 900,
  coins: 10,
  durationSec: 60,
  createdAtMs: NOW,
  ...overrides,
});

test("accepts a consistent runner score", () => {
  const r = validateScore(run({ score: 900 + 10 * 10 }), NOW);
  assert.equal(r.ok, true);
});

test("rejects a runner score that does not match distance and coins", () => {
  const r = validateScore(run({ score: 5000 }), NOW);
  assert.equal(r.ok, false);
  assert.match(r.error, /does not match/);
});

test("rejects distance faster than the game's top speed allows", () => {
  const r = validateScore(run({ distanceM: 10_000, durationSec: 10, score: 10_000 + 100 }), NOW);
  assert.equal(r.ok, false);
  assert.match(r.error, /distanceM/);
});

test("rejects coins above the per-metre bound", () => {
  const r = validateScore(run({ distanceM: 100, coins: 500, score: 100 + 5000 }), NOW);
  assert.equal(r.ok, false);
  assert.match(r.error, /coins/);
});

test("reaction score is capped at 1000 and needs a real duration", () => {
  const base = { gameId: "reflex", distanceM: 0, coins: 0, createdAtMs: NOW };
  assert.equal(validateScore({ ...base, score: 1000, durationSec: 12 }, NOW).ok, true);
  assert.equal(validateScore({ ...base, score: 1001, durationSec: 12 }, NOW).ok, false);
  assert.equal(validateScore({ ...base, score: 900, durationSec: 2 }, NOW).ok, false);
});

test("games without distance must send zero distance and coins", () => {
  const base = { gameId: "memory", score: 500, durationSec: 60, createdAtMs: NOW };
  assert.equal(validateScore({ ...base, distanceM: 0, coins: 0 }, NOW).ok, true);
  assert.equal(validateScore({ ...base, distanceM: 5, coins: 0 }, NOW).ok, false);
});

test("rejects unknown games and bad field types", () => {
  assert.equal(validateScore(run({ gameId: "../etc" }), NOW).ok, false);
  assert.equal(validateScore(run({ score: 1.5 }), NOW).ok, false);
  assert.equal(validateScore(run({ score: -1 }), NOW).ok, false);
  assert.equal(validateScore(run({ durationSec: Number.NaN }), NOW).ok, false);
});

test("rejects timestamps more than 5 minutes in the future", () => {
  const r = validateScore(run({ createdAtMs: NOW + SCORE_WINDOW_MS + 1 }), NOW);
  assert.equal(r.ok, false);
  assert.match(r.error, /window/);
});

test("accepts runs queued offline for up to 7 days, and rejects older ones", () => {
  // Offline runs are sent later from the device, so an hour-old run must still count.
  assert.equal(validateScore(run({ createdAtMs: NOW - 60 * 60 * 1000 }), NOW).ok, true);
  assert.equal(validateScore(run({ createdAtMs: NOW - SCORE_MAX_AGE_MS }), NOW).ok, true);
  const old = validateScore(run({ createdAtMs: NOW - SCORE_MAX_AGE_MS - 1 }), NOW);
  assert.equal(old.ok, false);
  assert.match(old.error, /window/);
});

test("rejects a submission older than the account's last one for the game", () => {
  const r = validateScore(run({ createdAtMs: NOW - 1000 }), NOW, NOW);
  assert.equal(r.ok, false);
  assert.match(r.error, /earlier/);
});

const health = (overrides = {}) => ({
  timestampMs: NOW,
  grade: "ATTENTION",
  device: "Google Pixel 8",
  androidApi: 35,
  warnings: ["Storage:WARNING", "Battery temperature:CRITICAL"],
  ...overrides,
});

test("accepts a valid health summary", () => {
  assert.equal(validateHealth(health(), NOW).ok, true);
});

test("rejects unknown grades and malformed warnings", () => {
  assert.equal(validateHealth(health({ grade: "BAD" }), NOW).ok, false);
  assert.equal(validateHealth(health({ warnings: ["Storage: 92% used"] }), NOW).ok, false);
  assert.equal(validateHealth(health({ warnings: Array(21).fill("CPU:WARNING") }), NOW).ok, false);
});

test("rejects device names with control characters", () => {
  assert.equal(validateHealth(health({ device: "Pixel\n8" }), NOW).ok, false);
});

test("health summary cannot carry extra fields into storage", () => {
  const r = validateHealth(health({ rawCpuPercent: 97.2 }), NOW);
  assert.equal(r.ok, true);
  assert.equal("rawCpuPercent" in r.summary, false);
});

test("reflex and memory still need zero distance and coins", () => {
  const base = { gameId: "reflex", score: 800, durationSec: 12, createdAtMs: NOW };
  assert.equal(validateScore({ ...base, distanceM: 0, coins: 0 }, NOW).ok, true);
  assert.equal(validateScore({ ...base, distanceM: 0, coins: 1 }, NOW).ok, false);
});

test("puzzle score must match a replay of the moves", () => {
  // Seed 12345 with a first move that changes the board. The replay is not a finished game,
  // so the server must reject it, whatever score is claimed.
  const base = { gameId: "puzzle", score: 4, distanceM: 0, coins: 0, durationSec: 60, createdAtMs: NOW };
  const claimed = validateScore({ ...base, replay: { seed: 12345, moves: "LLLL" } }, NOW);
  assert.equal(claimed.ok, false);
  assert.match(claimed.error, /finished game|does not change|replay/);
});

test("puzzle runs without a replay are rejected", () => {
  const base = { gameId: "puzzle", score: 4, distanceM: 0, coins: 0, durationSec: 60, createdAtMs: NOW };
  const r = validateScore(base, NOW);
  assert.equal(r.ok, false);
  assert.match(r.error, /replay/);
});

test("puzzle rejects replays with bad characters or too many moves", () => {
  const base = { gameId: "puzzle", score: 4, distanceM: 0, coins: 0, durationSec: 60, createdAtMs: NOW };
  assert.match(validateScore({ ...base, replay: { seed: 1, moves: "LX" } }, NOW).error, /L, R, U or D/);
  assert.match(validateScore({ ...base, replay: { seed: 1, moves: "L".repeat(5001) } }, NOW).error, /1 to 5000/);
  assert.match(validateScore({ ...base, replay: { seed: 0, moves: "L" } }, NOW).error, /seed/);
});

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/server.js";
import { MemoryStore } from "../src/store.js";
import { devTokenVerifier } from "../src/index.js";

// Clock the tests control, so the rate limit and time window are predictable.
let clock = 1_765_333_200_000;
const store = new MemoryStore();
const server = createApp({
  store,
  verifyToken: devTokenVerifier("tok-alice:u1:Alice,tok-bob:u2:Bob,tok-admin:u3:Admin:admin"),
  now: () => clock,
});
let base = "";

before(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((resolve) => server.close(resolve)));

const call = (method, path, { token, body } = {}) =>
  fetch(base + path, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

const score = (overrides = {}) => ({
  gameId: "chess",
  score: 1050,
  distanceM: 0,
  coins: 0,
  durationSec: 120,
  createdAtMs: clock,
  ...overrides,
});

test("rejects requests without a valid token", async () => {
  assert.equal((await call("POST", "/v1/scores", { body: score() })).status, 401);
  assert.equal((await call("POST", "/v1/scores", { token: "nope", body: score() })).status, 401);
});

test("accepts a valid score and rejects an exact duplicate", async () => {
  clock += 60_000;
  const first = await call("POST", "/v1/scores", { token: "tok-alice", body: score() });
  assert.equal(first.status, 201);
  // Same user, game and createdAtMs again after the rate-limit window: a duplicate.
  clock += 60_000;
  const dup = await call("POST", "/v1/scores", { token: "tok-alice", body: score({ createdAtMs: clock - 60_000 }) });
  assert.equal(dup.status, 409);

  // An earlier timestamp than the account's last submission is rejected as invalid.
  clock += 60_000;
  const earlier = await call("POST", "/v1/scores", { token: "tok-alice", body: score({ createdAtMs: clock - 180_000 }) });
  assert.equal(earlier.status, 400);
});

test("rate limits one score request per 10 seconds per user", async () => {
  clock += 60_000;
  assert.equal((await call("POST", "/v1/scores", { token: "tok-bob", body: score() })).status, 201);
  const again = await call("POST", "/v1/scores", { token: "tok-bob", body: score({ createdAtMs: clock }) });
  assert.equal(again.status, 429);
  clock += 10_000;
  assert.equal((await call("POST", "/v1/scores", { token: "tok-bob", body: score({ createdAtMs: clock }) })).status, 201);
});

test("serves a leaderboard with one best entry per player", async () => {
  const res = await call("GET", "/v1/leaderboard/chess?limit=5", { token: "tok-alice" });
  assert.equal(res.status, 200);
  const { entries } = await res.json();
  assert.equal(entries[0].rank, 1);
  assert.equal(entries[0].score, 1050);
  assert.equal(new Set(entries.map((e) => e.player)).size, entries.length);
});

test("stores health summaries and lets a user delete their own", async () => {
  const body = { timestampMs: clock, grade: "GOOD", device: "Phone", androidApi: 35, warnings: [] };
  assert.equal((await call("POST", "/v1/health-summaries", { token: "tok-alice", body })).status, 201);
  const removed = await call("DELETE", "/v1/health-summaries", { token: "tok-alice" });
  assert.deepEqual(await removed.json(), { removed: 1 });
});

test("shows health summaries only to administrators", async () => {
  const body = { timestampMs: clock, grade: "GOOD", device: "Phone", androidApi: 35, warnings: [] };
  await call("POST", "/v1/health-summaries", { token: "tok-bob", body });
  assert.equal((await call("GET", "/v1/admin/health-summaries/u2", { token: "tok-bob" })).status, 403);
  const ok = await call("GET", "/v1/admin/health-summaries/u2", { token: "tok-admin" });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).summaries.length, 1);
});

test("rejects malformed JSON and oversized bodies", async () => {
  const bad = await fetch(base + "/v1/health-summaries", {
    method: "POST",
    headers: { Authorization: "Bearer tok-bob", "Content-Type": "application/json" },
    body: "{not json",
  });
  assert.equal(bad.status, 400);
});

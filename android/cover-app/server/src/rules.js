// Server-side validation for the endpoints in docs/backend-contract.md.
// The client is not trusted, so every rule here runs on the server.
// Pure functions only: no I/O, so they are easy to test.
import { replayPuzzle } from "./puzzle.js";

export const GRADES = new Set(["GOOD", "ATTENTION", "CRITICAL"]);
export const SCORE_WINDOW_MS = 5 * 60 * 1000;           // how far a run may be in the future
export const SCORE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // queued runs may arrive up to a week late
export const SCORE_RATE_LIMIT_MS = 10 * 1000;
export const HEALTH_MAX_AGE_MS = 2 * 24 * 60 * 60 * 1000;   // a delayed upload may be up to 2 days old
export const HEALTH_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
export const MAX_WARNINGS = 20;
export const MAX_DURATION_S = 6 * 60 * 60;
const WARNING_PATTERN = /^[A-Za-z ]{1,32}:(WARNING|CRITICAL)$/;

const noDistance = () => 0;

// One entry per game id. The Android registry and the Godot scripts use the same ids.
// Runners (rush, car_racing) must match the client's score formula exactly:
//   score = distance + 10 * coins.
// Other games are checked against a ceiling for their score.
export const GAME_RULES = {
  rush: {
    exactScore: (r) => r.distanceM + 10 * r.coins,
    maxDistance: (r) => 34 * r.durationSec + 5,      // Rush top speed is 34 m/s
    maxCoins: (r) => Math.floor(r.distanceM / 2) + 5, // at most 3 coins per row, rows at least 6 m apart
    minDuration: 3,
  },
  car_racing: {
    exactScore: (r) => r.distanceM + 10 * r.coins,
    maxDistance: (r) => 45 * r.durationSec + 5,      // 900 px/s at 20 px per metre
    maxCoins: (r) => Math.floor(r.distanceM / 2) + 5,
    minDuration: 3,
  },
  reflex: {
    maxScore: () => 1000,                             // 1000 minus the average reaction in ms
    maxDistance: noDistance,
    maxCoins: noDistance,
    minDuration: 7,                                   // five rounds, each waits at least 1.5 s
  },
  puzzle: {
    replay: true,                                     // score must equal the replayed game exactly
    maxDistance: noDistance,
    maxCoins: noDistance,
    minDuration: 3,
  },
  memory: {
    maxScore: () => 1000,
    maxDistance: noDistance,
    maxCoins: noDistance,
    minDuration: 8,
  },
  chess: {
    maxScore: () => 1100,                             // win 1000 plus up to 100
    maxDistance: noDistance,
    maxCoins: noDistance,
    minDuration: 2,
  },
};

const isNonNegInt = (v) => Number.isInteger(v) && v >= 0;

function fail(error) {
  return { ok: false, error };
}

/**
 * Validates one score submission.
 * @param {unknown} body            parsed JSON body
 * @param {number} nowMs            server clock
 * @param {number|undefined} lastCreatedAtMs  this user's latest accepted createdAtMs for the game
 */
export function validateScore(body, nowMs, lastCreatedAtMs) {
  if (!body || typeof body !== "object") return fail("body must be a JSON object");
  const rule = Object.hasOwn(GAME_RULES, body.gameId) ? GAME_RULES[body.gameId] : undefined;
  if (!rule) return fail("unknown gameId");

  const { score, distanceM, coins, durationSec, createdAtMs } = body;
  if (!isNonNegInt(score) || !isNonNegInt(distanceM) || !isNonNegInt(coins)) {
    return fail("score, distanceM and coins must be non-negative integers");
  }
  if (typeof durationSec !== "number" || !Number.isFinite(durationSec)
      || durationSec < 0 || durationSec > MAX_DURATION_S) {
    return fail("durationSec is out of range");
  }
  if (!Number.isInteger(createdAtMs)) return fail("createdAtMs must be an integer");
  if (createdAtMs - nowMs > SCORE_WINDOW_MS || nowMs - createdAtMs > SCORE_MAX_AGE_MS) {
    return fail("createdAtMs is outside the accepted window (not more than 5 minutes ahead, not more than 7 days old)");
  }
  if (lastCreatedAtMs !== undefined && createdAtMs < lastCreatedAtMs) {
    return fail("createdAtMs is earlier than this account's last submission for the game");
  }
  if (durationSec < rule.minDuration) return fail("run is too short to be real");
  if (distanceM > rule.maxDistance(body)) return fail("distanceM is higher than the game allows");
  if (coins > rule.maxCoins(body)) return fail("coins is higher than the game allows");

  if (rule.replay) {
    const replayed = replayPuzzle(body.replay);
    if (!replayed.ok) return fail(replayed.error);
    if (score !== replayed.score) return fail("score does not match the replayed game");
    // A person cannot make more than about 8 moves a second.
    if (replayed.moveCount > durationSec * 8 + 8) return fail("replay has more moves than the run duration allows");
  } else if (rule.exactScore) {
    if (score !== rule.exactScore(body)) return fail("score does not match distance and coins");
  } else if (score > rule.maxScore(body)) {
    return fail("score is higher than the game allows");
  }

  return {
    ok: true,
    run: { gameId: body.gameId, score, distanceM, coins, durationSec, createdAtMs },
  };
}

/** Validates one health summary. Only the grade, device, API level and warning names are accepted. */
export function validateHealth(body, nowMs) {
  if (!body || typeof body !== "object") return fail("body must be a JSON object");
  const { timestampMs, grade, device, androidApi, warnings } = body;

  if (!Number.isInteger(timestampMs)
      || nowMs - timestampMs > HEALTH_MAX_AGE_MS
      || timestampMs - nowMs > SCORE_WINDOW_MS) {
    return fail("timestampMs is outside the accepted window");
  }
  if (!GRADES.has(grade)) return fail("grade must be GOOD, ATTENTION or CRITICAL");
  if (typeof device !== "string" || device.length < 1 || device.length > 80
      || /[\u0000-\u001f]/.test(device)) {
    return fail("device must be 1 to 80 printable characters");
  }
  if (!Number.isInteger(androidApi) || androidApi < 1 || androidApi > 100) {
    return fail("androidApi is out of range");
  }
  if (!Array.isArray(warnings) || warnings.length > MAX_WARNINGS
      || !warnings.every((w) => typeof w === "string" && WARNING_PATTERN.test(w))) {
    return fail("warnings must be up to 20 entries like 'Storage:WARNING'");
  }

  return { ok: true, summary: { timestampMs, grade, device, androidApi, warnings } };
}

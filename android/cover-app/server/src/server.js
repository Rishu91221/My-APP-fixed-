// HTTP layer for docs/backend-contract.md. Uses only node:http, so there are no dependencies.
import { createServer } from "node:http";
import {
  HEALTH_RETENTION_MS,
  SCORE_RATE_LIMIT_MS,
  validateHealth,
  validateScore,
} from "./rules.js";

const MAX_BODY_BYTES = 16 * 1024;

/** Decodes one path segment. Returns null for malformed percent-encoding instead of throwing. */
function safeDecode(segment) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

/** Parses ?limit=. Anything that is not a number falls back to 10. The range is 1 to 50. */
export function parseLimit(raw) {
  const n = Number(raw ?? 10);
  if (!Number.isFinite(n)) return 10;
  return Math.min(Math.max(Math.trunc(n), 1), 50);
}

/**
 * @param {object} deps
 * @param {import("./store.js").MemoryStore} deps.store
 * @param {(token: string) => Promise<{userId: string, displayName: string, admin?: boolean} | null>} deps.verifyToken
 * @param {() => number} [deps.now]
 */
export function createApp({ store, verifyToken, now = () => Date.now() }) {
  return createServer(async (req, res) => {
    try {
      await handle(req, res, { store, verifyToken, now });
    } catch (err) {
      // Log the detail on the server only. The client gets a generic error.
      console.error("unhandled", err);
      send(res, 500, { error: "internal error" });
    }
  });
}

async function handle(req, res, deps) {
  const url = new URL(req.url ?? "/", "http://localhost");
  const path = url.pathname.replace(/\/+$/, "");

  const user = await authenticate(req, deps.verifyToken);
  if (!user) return send(res, 401, { error: "missing or invalid token" });

  if (req.method === "POST" && path === "/v1/scores") {
    return postScore(req, res, user, deps);
  }
  if (req.method === "GET" && path.startsWith("/v1/leaderboard/")) {
    const gameId = safeDecode(path.slice("/v1/leaderboard/".length));
    if (gameId === null) return send(res, 400, { error: "malformed game id" });
    const limit = parseLimit(url.searchParams.get("limit"));
    const rows = deps.store.topScores(gameId, limit);
    return send(res, 200, {
      entries: rows.map((r, i) => ({
        rank: i + 1,
        player: r.displayName,
        score: r.score,
        distanceM: r.distanceM,
        createdAtMs: r.createdAtMs,
      })),
    });
  }
  if (req.method === "POST" && path === "/v1/health-summaries") {
    return postHealth(req, res, user, deps);
  }
  if (req.method === "DELETE" && path === "/v1/health-summaries") {
    const removed = deps.store.deleteHealthFor(user.userId);
    return send(res, 200, { removed });
  }
  if (req.method === "GET" && path.startsWith("/v1/admin/health-summaries/")) {
    if (!user.admin) return send(res, 403, { error: "administrators only" });
    const target = safeDecode(path.slice("/v1/admin/health-summaries/".length));
    if (target === null) return send(res, 400, { error: "malformed user id" });
    // Summaries older than the 90 day retention are not returned, even if not yet deleted.
    const oldestKept = deps.now() - HEALTH_RETENTION_MS;
    return send(res, 200, { summaries: deps.store.healthFor(target, oldestKept) });
  }
  return send(res, 404, { error: "not found" });
}

async function postScore(req, res, user, deps) {
  const nowMs = deps.now();
  // Contract: at most one score request per 10 seconds per user.
  const last = deps.store.lastSubmission(user.userId);
  if (last !== undefined && nowMs - last < SCORE_RATE_LIMIT_MS) {
    return send(res, 429, { error: "too many requests, try again shortly" });
  }
  deps.store.markSubmission(user.userId, nowMs);

  const body = await readJson(req, res);
  if (body === undefined) return;

  const latest = deps.store.latestCreatedAt(user.userId, body?.gameId);
  const checked = validateScore(body, nowMs, latest);
  if (!checked.ok) return send(res, 400, { error: checked.error });

  // Contract: reject duplicates keyed by (user, game, createdAtMs).
  if (deps.store.hasScore(user.userId, checked.run.gameId, checked.run.createdAtMs)) {
    return send(res, 409, { error: "duplicate submission" });
  }
  deps.store.addScore({ ...checked.run, userId: user.userId, displayName: user.displayName });
  return send(res, 201, { ok: true });
}

async function postHealth(req, res, user, deps) {
  const body = await readJson(req, res);
  if (body === undefined) return;
  const checked = validateHealth(body, deps.now());
  if (!checked.ok) return send(res, 400, { error: checked.error });
  deps.store.addHealth(checked.summary, user.userId, deps.now());
  return send(res, 201, { ok: true });
}

async function authenticate(req, verifyToken) {
  const header = req.headers.authorization ?? "";
  if (!header.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length).trim();
  if (!token) return null;
  return verifyToken(token);
}

/** Reads and parses the body. Sends the error itself and returns undefined when the body is bad. */
async function readJson(req, res) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      send(res, 413, { error: "body too large" });
      req.destroy();
      return undefined;
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    send(res, 400, { error: "body is not valid JSON" });
    return undefined;
  }
}

function send(res, status, payload) {
  if (res.headersSent) return;
  const body = payload === undefined ? "" : JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  res.end(body);
}

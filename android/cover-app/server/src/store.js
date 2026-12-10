// In-memory store for the reference server. Data is lost on restart.
// Replace it with your database, keeping the same methods. Nothing here is shared between processes.
import { HEALTH_RETENTION_MS } from "./rules.js";

export class MemoryStore {
  constructor() {
    this.scores = [];          // {userId, displayName, gameId, score, distanceM, coins, durationSec, createdAtMs}
    this.healthSummaries = []; // {userId, ...summary, storedAtMs}
    this.lastCreatedAt = new Map();   // "userId|gameId" -> latest accepted createdAtMs
    this.lastSubmitAt = new Map();    // userId -> server time of the last score request
  }

  hasScore(userId, gameId, createdAtMs) {
    return this.scores.some(
      (s) => s.userId === userId && s.gameId === gameId && s.createdAtMs === createdAtMs,
    );
  }

  latestCreatedAt(userId, gameId) {
    return this.lastCreatedAt.get(`${userId}|${gameId}`);
  }

  addScore(record) {
    this.scores.push(record);
    const key = `${record.userId}|${record.gameId}`;
    const prev = this.lastCreatedAt.get(key) ?? 0;
    this.lastCreatedAt.set(key, Math.max(prev, record.createdAtMs));
  }

  /** Highest scores for a game, one best entry per player. */
  topScores(gameId, limit) {
    const best = new Map();
    for (const s of this.scores) {
      if (s.gameId !== gameId) continue;
      const current = best.get(s.userId);
      if (!current || s.score > current.score) best.set(s.userId, s);
    }
    return [...best.values()]
      .sort((a, b) => b.score - a.score || a.createdAtMs - b.createdAtMs)
      .slice(0, limit);
  }

  addHealth(summary, userId, nowMs) {
    const cutoff = nowMs - HEALTH_RETENTION_MS;
    this.healthSummaries = this.healthSummaries.filter((h) => h.storedAtMs >= cutoff);
    this.healthSummaries.push({ ...summary, userId, storedAtMs: nowMs });
  }

  /** Summaries for one user stored at or after oldestKeptMs. */
  healthFor(userId, oldestKeptMs = -Infinity) {
    return this.healthSummaries.filter((h) => h.userId === userId && h.storedAtMs >= oldestKeptMs);
  }

  deleteHealthFor(userId) {
    const before = this.healthSummaries.length;
    this.healthSummaries = this.healthSummaries.filter((h) => h.userId !== userId);
    return before - this.healthSummaries.length;
  }

  lastSubmission(userId) {
    return this.lastSubmitAt.get(userId);
  }

  markSubmission(userId, nowMs) {
    this.lastSubmitAt.set(userId, nowMs);
  }
}

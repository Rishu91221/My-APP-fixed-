# Backend contract for MY-APP

The app talks to the existing backend over HTTPS with JSON. Every endpoint is optional. The app works fully offline without them.
A reference implementation of this contract, with tests, is in `server/`. It uses an in-memory store and development tokens, so replace both before real use.

## Authentication

`Authorization: Bearer <token>`, using the same session token as the rest of the app. Requests without a valid token get `401`.

## Status codes and retries

| Status | Meaning | App behaviour |
|---|---|---|
| 200, 201 | Accepted | Done |
| 409 | Duplicate (the server already has this record) | Treated as done |
| 400, 413, 422 | Rejected: the data breaks a rule | Not retried |
| 401, 408, 429, 5xx, network error | Temporary | Retried with exponential backoff, up to 12 attempts |

## POST /v1/scores

Records one finished run for the leaderboard. Sent only when the user has turned on "Share scores". The app queues each run and sends it in the background, so a run is never lost to a bad connection or the rate limit.

Request:

```json
{
  "gameId": "rush",
  "score": 1234,
  "distanceM": 980,
  "coins": 42,
  "durationSec": 61.5,
  "createdAtMs": 1765333200000
}
```

Field meanings:
- `gameId`: one of `rush`, `car_racing`, `reflex`, `puzzle`, `memory`, `chess`.
- `distanceM`, `coins`: zero for games that have no distance or coins.
- `durationSec`: how long the run lasted, measured on the device.
- `createdAtMs`: when the run ended, on the device clock.

### Server validation rules

The client is not trusted, so every rule below runs on the server.

| Rule | Detail |
|---|---|
| Types | `score`, `distanceM`, `coins` are non-negative integers. `durationSec` is a finite number from 0 to 21600. |
| Known game | `gameId` must be in the table below. |
| Time window | `createdAtMs` must not be more than 5 minutes ahead of the server clock, nor more than 7 days old (offline runs are sent late). |
| Order | `createdAtMs` must not be earlier than this account's last accepted run for the game. |
| Duplicates | `(userId, gameId, createdAtMs)` is the key. A repeat returns `409`. |
| Rate limit | One score request per 10 seconds per user. Faster requests return `429`. |

Per-game limits:

| gameId | Score rule | Distance and coins | Minimum duration |
|---|---|---|---|
| `rush` | Exactly `distanceM + 10 × coins` | Distance at most `34 × duration + 5`. Coins at most `distance / 2 + 5`. | 3 s |
| `car_racing` | Exactly `distanceM + 10 × coins` | Distance at most `45 × duration + 5`. Coins at most `distance / 2 + 5`. | 3 s |
| `reflex` | At most 1000 | Both zero | 7 s |
| `puzzle` | Must equal the score of a replay (see below) | Both zero | 3 s |
| `memory` | At most 1000 | Both zero | 8 s |
| `chess` | At most 1100 | Both zero | 2 s |

`puzzle` needs a `replay` field: `{"seed": 1..4294967295, "moves": "LRUD..."}`. The game is deterministic: a xorshift32 generator seeded with `seed` places every new tile. The server replays the moves, each must change the board, and the game must end exactly at the last move. The score must equal the replayed score. A run may not have more than 8 moves per second of `durationSec`, plus 8. Up to 5000 moves.

Response: `201` with `{"ok": true}`.

## GET /v1/leaderboard/{gameId}?limit=10

Top scores for a game, one best entry per player. `limit` is 1 to 50. Requires a token.

Response `200`:

```json
{
  "entries": [
    { "rank": 1, "player": "Alice", "score": 1500, "distanceM": 1200, "createdAtMs": 1765333200000 }
  ]
}
```

## POST /v1/health-summaries

Stores a health grade. Sent at most every 6 hours, and only when the user has turned on "Share a health summary". The request is made in the background, so the app does not need to be open.

Request:

```json
{
  "timestampMs": 1765333200000,
  "grade": "ATTENTION",
  "device": "Google Pixel 8",
  "androidApi": 35,
  "warnings": ["Storage:WARNING", "Thermal:WARNING"]
}
```

The payload contains no raw sensor readings and no measured values. The device model is the only identifying field, and it is needed for support.

Server rules:
- `grade` must be `GOOD`, `ATTENTION`, or `CRITICAL`.
- `timestampMs` must be at most 5 minutes in the future and at most 2 days old.
- `device` is 1 to 80 printable characters.
- `warnings` is at most 20 entries, each matching `Name:WARNING` or `Name:CRITICAL`.
- Summaries are kept for 90 days, then deleted.
- Only administrators can read them, with `GET /v1/admin/health-summaries/{userId}`.

Response: `201` with `{"ok": true}`.

## DELETE /v1/health-summaries

Deletes every health summary stored for the signed-in user. Response `200` with `{"removed": n}`. The app calls this when the user turns sharing off, and retries on network errors.

## Consent and privacy

- Both features are off by default. The app turns them on only after the user enables the matching switch.
- Revoking consent in the app stops future uploads. Queued scores are also dropped when sharing is off, because the worker checks the setting before sending.
- The server should honour a deletion request for stored summaries.

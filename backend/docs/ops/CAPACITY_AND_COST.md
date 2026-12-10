# G-7 / G-8 — Capacity & cost model

## Capacity drivers
| Resource | Driver | Rough planning |
|----------|--------|----------------|
| Postgres | devices × tasks/day × audit rows | ~1–5 KB/audit row; size for 365d+ |
| Redis | sessions + rate-limit ZSETs | small vs Postgres |
| NATS | concurrent live streams | bandwidth × viewers |
| S3 | loot volume | GB/device/month |
| Backend CPU | pollers + crypto + WS | scale horizontally |

## Example sizing (starting point)
- 1k devices, 1 poll/20s → ~50 polls/s
- Task bursts: size DB pool (20 write + 20 read) and edge rate limits

## Cost model (unit placeholders)
- Per device-month (compute + storage)
- Per GB loot retained
- Per million audit entries stored
Track in finance sheet; update quarterly.

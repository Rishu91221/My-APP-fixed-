# D-9 Deadman share offline storage

1. Arm deadman in the dashboard / API
2. Immediately **export shares** (one-time API)
3. Write each share to paper or encrypt to USB for one holder
4. Confirm holders can reconstruct threshold offline
5. Delete the export file from operator workstations
6. Record holder list in the offline runbook only (not in the app DB beyond metadata)

If shares and `MASTER_KEY` live on the same laptop, Shamir provides no real protection.

# I-4 Load testing
```bash
k6 run -e BASE=http://127.0.0.1:8080 -e VUS=100 -e DURATION=5m loadtest/pollers.js
```
Scale up with real device auth fixtures for poll/dispatch scenarios.

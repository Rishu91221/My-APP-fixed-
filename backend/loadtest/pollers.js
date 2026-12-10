/**
 * I-4 Load testing — k6 script for device poll storm.
 * k6 run -e BASE=http://127.0.0.1:8080 -e VUS=100 loadtest/pollers.js
 */
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  scenarios: {
    pollers: {
      executor: 'constant-vus',
      vus: Number(__ENV.VUS || 50),
      duration: __ENV.DURATION || '2m',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.05'],
    http_req_duration: ['p(95)<2000'],
  },
};

const BASE = __ENV.BASE || 'http://127.0.0.1:8080';

export default function () {
  const res = http.get(`${BASE}/readyz`);
  check(res, { 'readyz 200 or 503': (r) => r.status === 200 || r.status === 503 });
  // Authenticated poll requires device HMAC — use staging tokens via env in real runs
  sleep(1);
}

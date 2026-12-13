/**
 * ISO/IEC 25010:2023 — Performance Efficiency (Time Behaviour & Capacity)
 * Progressive Load Scaling Test against FARNOVIX Rust API Gateway.
 *
 * Usage:
 *   k6 run benchmarks/k6/01_progressive_load.js
 *   k6 run -e BASE_URL=http://127.0.0.1:8080 -e PEAK_VUS=300 benchmarks/k6/01_progressive_load.js
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate } from 'k6/metrics';

const BASE_URL = (__ENV.BASE_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');
const PEAK_VUS = Number(__ENV.PEAK_VUS || 200);
const TARGET_TICKET_ID = __ENV.TICKET_ID || '00000000-0000-4000-f000-000000000101';

const errorRate = new Rate('fnx_error_rate');

export const options = {
  stages: [
    { duration: '15s', target: Math.max(10, Math.round(PEAK_VUS * 0.15)) },
    { duration: '25s', target: Math.max(25, Math.round(PEAK_VUS * 0.5)) },
    { duration: '30s', target: PEAK_VUS },
    { duration: '15s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.02'],
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
    fnx_error_rate: ['rate<0.02'],
  },
};

export default function () {
  const resCatalog = http.get(`${BASE_URL}/api/v1/events`);
  const ok1 = check(resCatalog, {
    'GET /events status 200': (r) => r.status === 200,
    'GET /events success true': (r) => r.json('success') === true,
  });
  errorRate.add(!ok1);

  const resDetail = http.get(`${BASE_URL}/api/v1/events/slug/jakarta-jazz-night-2027`);
  const ok2 = check(resDetail, {
    'GET /events/slug status 200': (r) => r.status === 200,
  });
  errorRate.add(!ok2);

  const resQuota = http.get(`${BASE_URL}/api/v1/bookings/quota/${TARGET_TICKET_ID}`);
  const ok3 = check(resQuota, {
    'GET /bookings/quota status 200': (r) => r.status === 200,
  });
  errorRate.add(!ok3);

  sleep(0.2);
}

export function handleSummary(data) {
  const dur = data.metrics.http_req_duration?.values || {};
  const reqs = data.metrics.http_reqs?.values || {};
  const failed = data.metrics.http_req_failed?.values || {};

  const summary = {
    scenario: '01_progressive_load',
    iso_characteristic: 'Performance Efficiency (Time Behaviour & Capacity)',
    peak_vus: PEAK_VUS,
    total_requests: reqs.count || 0,
    throughput_rps: Number((reqs.rate || 0).toFixed(2)),
    avg_latency_ms: Number((dur.avg || 0).toFixed(2)),
    p95_latency_ms: Number((dur['p(95)'] || 0).toFixed(2)),
    p99_latency_ms: Number((dur['p(99)'] || 0).toFixed(2)),
    error_rate_pct: Number(((failed.rate || 0) * 100).toFixed(3)),
  };

  const csvHeader = 'scenario,peak_vus,total_requests,throughput_rps,avg_ms,p95_ms,p99_ms,error_rate_pct\n';
  const csvRow = `${summary.scenario},${summary.peak_vus},${summary.total_requests},${summary.throughput_rps},${summary.avg_latency_ms},${summary.p95_latency_ms},${summary.p99_latency_ms},${summary.error_rate_pct}\n`;

  return {
    'benchmarks/results/01_progressive_load.json': JSON.stringify(summary, null, 2),
    'benchmarks/results/01_progressive_load.csv': csvHeader + csvRow,
    stdout: `\n=== ISO/IEC 25010:2023 Progressive Load Summary ===\n${JSON.stringify(summary, null, 2)}\n`,
  };
}

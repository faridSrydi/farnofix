/**
 * ISO/IEC 25010:2023 — Functional Suitability (Functional Correctness)
 * Concurrent Ticket-War Benchmark: compares LOCK_MODE=none vs LOCK_MODE=redis.
 *
 * Resets a ticket category to an exact quota (default: 50), launches VUS concurrent
 * buyers (default: 200) simultaneously, and verifies 0 overselling!
 *
 * Usage:
 *   k6 run -e BASE_URL=http://127.0.0.1:8080 -e QUOTA=50 -e VUS=200 benchmarks/k6/02_ticket_war.js
 *   k6 run -e FULL_CHECKOUT=true benchmarks/k6/02_ticket_war.js
 */

import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

const BASE_URL = (__ENV.BASE_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');
const QUOTA = Number(__ENV.QUOTA || 50);
const VUS = Number(__ENV.VUS || 200);
const FULL_CHECKOUT = (__ENV.FULL_CHECKOUT || 'false') === 'true';
const TICKET_ID = __ENV.TICKET_ID || '00000000-0000-4000-f000-000000000102';
const ADMIN_EMAIL = __ENV.ADMIN_EMAIL || 'admin@farnovix.id';
const ADMIN_PASSWORD = __ENV.ADMIN_PASSWORD || 'farnovix123';

const bookingSuccess = new Counter('fnx_booking_success');
const bookingOutOfStock = new Counter('fnx_booking_out_of_stock');
const bookingLockBusy = new Counter('fnx_booking_lock_busy');
const bookingOtherErr = new Counter('fnx_booking_other_err');

export const options = {
  scenarios: {
    ticket_war_burst: {
      executor: 'per-vu-iterations',
      vus: VUS,
      iterations: 1,
      maxDuration: '60s',
    },
  },
};

export function setup() {
  // Login as Admin to reset the target ticket category quota cleanly before burst
  const loginRes = http.post(
    `${BASE_URL}/api/v1/auth/login`,
    JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
    { headers: { 'Content-Type': 'application/json' } },
  );
  check(loginRes, { 'admin login 200': (r) => r.status === 200 });
  const token = loginRes.json('data.token');

  const resetRes = http.post(
    `${BASE_URL}/api/v1/bookings/quota/${TICKET_ID}/reset-benchmark`,
    JSON.stringify({ quota: QUOTA }),
    {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    },
  );
  check(resetRes, { 'reset benchmark quota 200': (r) => r.status === 200 });

  const before = http.get(`${BASE_URL}/api/v1/bookings/quota/${TICKET_ID}`).json('data');
  return { token, lockMode: before?.lockMode || 'unknown' };
}

export default function () {
  const idemKey = `war-${__VU}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const payload = JSON.stringify({
    ticketCategoryId: TICKET_ID,
    qty: 1,
    buyerName: `War Buyer ${__VU}`,
    buyerEmail: `buyer${__VU}@ticketwar.test`,
    buyerPhone: '081200000000',
    participantNames: [`War Buyer ${__VU}`],
  });

  const res = http.post(`${BASE_URL}/api/v1/bookings`, payload, {
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': idemKey,
    },
  });

  if (res.status === 201 || res.status === 200) {
    bookingSuccess.add(1);
    if (FULL_CHECKOUT) {
      const b = res.json('data');
      const chargeRes = http.post(
        `${BASE_URL}/api/v1/payments/charge`,
        JSON.stringify({
          bookingId: b.id,
          orderCode: b.orderCode,
          organizerId: b.organizerId,
          eventId: b.eventId,
          ticketCategoryId: b.ticketCategoryId,
          ticketName: b.ticketName,
          qty: b.qty,
          buyerName: b.buyerName,
          buyerEmail: b.buyerEmail,
          participants: b.participants,
          paymentMethod: 'qris',
          grossAmount: b.total,
          serviceFee: b.fee,
          expiresAt: b.expiresAt,
          paymentSignature: b.paymentSignature,
        }),
        { headers: { 'Content-Type': 'application/json', 'Idempotency-Key': `${idemKey}-pay` } },
      );
      if (chargeRes.status === 201 || chargeRes.status === 200) {
        http.post(`${BASE_URL}/api/v1/payments/${b.orderCode}/simulate-pay`, null);
      }
    }
  } else if (res.status === 409) {
    bookingOutOfStock.add(1);
  } else if (res.status === 429) {
    bookingLockBusy.add(1);
  } else {
    bookingOtherErr.add(1);
  }
}

export function teardown(setupData) {
  const after = http.get(`${BASE_URL}/api/v1/bookings/quota/${TICKET_ID}`).json('data');
  console.log(
    `\n[TICKET WAR AUDIT] lockMode=${setupData.lockMode} quota=${after?.quota} reserved=${after?.reserved} sold=${after?.sold} oversold=${after?.oversold}`,
  );
  return after;
}

export function handleSummary(data) {
  const dur = data.metrics.http_req_duration?.values || {};
  const okCount = data.metrics.fnx_booking_success?.values?.count || 0;
  const oosCount = data.metrics.fnx_booking_out_of_stock?.values?.count || 0;
  const busyCount = data.metrics.fnx_booking_lock_busy?.values?.count || 0;
  const errCount = data.metrics.fnx_booking_other_err?.values?.count || 0;
  const oversold = Math.max(0, okCount - QUOTA);
  const tag = __ENV.LOCK_TAG || 'run';

  const summary = {
    scenario: '02_ticket_war',
    iso_characteristic: 'Functional Suitability (Functional Correctness)',
    tag,
    concurrent_vus: VUS,
    configured_quota: QUOTA,
    successful_bookings: okCount,
    rejected_out_of_stock_409: oosCount,
    rejected_lock_busy_429: busyCount,
    other_errors: errCount,
    oversold_tickets: oversold,
    consistency_pass: oversold === 0 && okCount <= QUOTA,
    avg_latency_ms: Number((dur.avg || 0).toFixed(2)),
    p95_latency_ms: Number((dur['p(95)'] || 0).toFixed(2)),
    p99_latency_ms: Number((dur['p(99)'] || 0).toFixed(2)),
  };

  return {
    [`benchmarks/results/02_ticket_war_${tag}.json`]: JSON.stringify(summary, null, 2),
    stdout: `\n=== ISO/IEC 25010:2023 Ticket War Summary (${tag}) ===\n${JSON.stringify(summary, null, 2)}\n`,
  };
}

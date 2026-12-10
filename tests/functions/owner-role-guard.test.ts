import { describe, expect, it } from 'vitest';
import { SESSION_COOKIE_NAME } from '../../functions/_lib/auth-guard';
import { signCookiePayload } from '../../functions/_lib/crypto';
import type { PagesEnv } from '../../functions/_lib/env';
import { onRequestPost as approveBooking } from '../../functions/api/owner/bookings/[id]/approve';
import { onRequestPost as denyBooking } from '../../functions/api/owner/bookings/[id]/deny';
import { onRequestPost as requestPayment } from '../../functions/api/owner/bookings/[id]/request-payment';

const TEST_ENV: PagesEnv = {
  GOOGLE_CLIENT_ID: 'test.apps.googleusercontent.com',
  COOKIE_SIGNING_SECRET: 'test-signing-secret-at-least-32-chars-long-0123456789',
  ORDS_BASE_URL: 'https://mock-adb.example.com/ords/pickle_dev',
  ORDS_CLIENT_ID: 'mock-id',
  ORDS_CLIENT_SECRET: 'mock-secret',
  APP_ORIGIN: 'https://dinktogo.pages.dev',
};

async function makeAdminContext(url: string, body?: unknown) {
  const adminCookie = await signCookiePayload(
    { uid: 99, role: 'ADMIN' },
    TEST_ENV.COOKIE_SIGNING_SECRET,
    3600,
  );
  const request = new Request(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'https://dinktogo.pages.dev',
      'X-Requested-With': 'fetch',
      Cookie: `${SESSION_COOKIE_NAME}=${adminCookie}`,
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  return {
    request,
    env: TEST_ENV,
    params: { id: '42' },
    data: {},
    functionPath: '/api/owner/bookings/[id]',
    waitUntil: () => {},
    passThroughOnException: () => {},
    next: async () => new Response(),
  } as unknown as Parameters<typeof approveBooking>[0];
}

describe('Hard rule: ADMIN tokens are strictly rejected from owner booking endpoints', () => {
  it('returns 403 FORBIDDEN when an ADMIN tries to approve a booking', async () => {
    const res = await approveBooking(
      await makeAdminContext('https://dinktogo.pages.dev/api/owner/bookings/42/approve'),
    );
    expect(res.status).toBe(403);
    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('FORBIDDEN');
  });

  it('returns 403 FORBIDDEN when an ADMIN tries to deny a booking', async () => {
    const res = await denyBooking(
      await makeAdminContext('https://dinktogo.pages.dev/api/owner/bookings/42/deny', {
        denialReasonCode: 'OTHER',
        note: 'Test',
      }),
    );
    expect(res.status).toBe(403);
  });

  it('returns 403 FORBIDDEN when an ADMIN tries to request payment', async () => {
    const res = await requestPayment(
      await makeAdminContext('https://dinktogo.pages.dev/api/owner/bookings/42/request-payment'),
    );
    expect(res.status).toBe(403);
  });
});

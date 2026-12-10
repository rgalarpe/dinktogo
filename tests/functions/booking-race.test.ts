import { afterEach, describe, expect, it, vi } from 'vitest';
import { SESSION_COOKIE_NAME } from '../../functions/_lib/auth-guard';
import { signCookiePayload } from '../../functions/_lib/crypto';
import type { PagesEnv } from '../../functions/_lib/env';
import { onRequestPost } from '../../functions/api/bookings/index';

const TEST_ENV: PagesEnv = {
  GOOGLE_CLIENT_ID: 'test-client.apps.googleusercontent.com',
  COOKIE_SIGNING_SECRET: 'test-signing-secret-at-least-32-chars-long-0123456789',
  ORDS_BASE_URL: 'https://mock-adb.example.com/ords/pickle_dev',
  ORDS_CLIENT_ID: 'mock-client-id',
  ORDS_CLIENT_SECRET: 'mock-client-secret',
  APP_ORIGIN: 'https://dinktogo.pages.dev',
};

describe('Simultaneous double-booking race condition (POST /api/bookings)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('allows exactly one booking to succeed (201) and rejects the concurrent rival with 409 SLOT_TAKEN', async () => {
    // Simulates Oracle ADB unique index `uq_active_slot` + `uq_bookings_idempotency`
    const claimedSlots = new Set<string>();
    const idempotencyMap = new Map<string, number>();
    let nextBookingId = 100;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString();

        if (url.endsWith('/oauth/token')) {
          return new Response(
            JSON.stringify({ access_token: 'mock-ords-token', expires_in: 3600 }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }

        if (url.includes('/api/v1/users/')) {
          const uid = Number(url.split('/').pop());
          return new Response(
            JSON.stringify({
              id: uid,
              email: `user${uid}@example.com`,
              fullName: `Player ${uid}`,
              phone: '+639171234567',
              city: 'Cagayan de Oro',
              role: 'USER',
              status: 'ACTIVE',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }

        if (url.endsWith('/api/v1/bookings') && init?.method === 'POST') {
          const body = JSON.parse(String(init.body)) as {
            courtId: number;
            idempotencyKey: string;
            slotStartsUtc: string[];
          };

          const existingId = idempotencyMap.get(body.idempotencyKey);
          if (existingId !== undefined) {
            return new Response(JSON.stringify({ bookingId: existingId, idempotentReplay: true }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }

          // Atomic check-and-claim mirroring Oracle `SELECT ... FOR UPDATE` + `uq_active_slot`
          for (const slot of body.slotStartsUtc) {
            const key = `${body.courtId}::${slot}`;
            if (claimedSlots.has(key)) {
              return new Response(
                JSON.stringify({
                  error: {
                    code: 'SLOT_TAKEN',
                    message: 'That court slot was just claimed by another player.',
                  },
                }),
                { status: 409, headers: { 'Content-Type': 'application/json' } },
              );
            }
          }

          for (const slot of body.slotStartsUtc) {
            claimedSlots.add(`${body.courtId}::${slot}`);
          }
          nextBookingId += 1;
          idempotencyMap.set(body.idempotencyKey, nextBookingId);

          return new Response(
            JSON.stringify({ bookingId: nextBookingId, status: 'PENDING', totalPhp: 300 }),
            { status: 201, headers: { 'Content-Type': 'application/json' } },
          );
        }

        return new Response('Not found', { status: 404 });
      }),
    );

    const makeContext = async (uid: number, idempotencyKey: string) => {
      const sessionCookie = await signCookiePayload(
        { uid, role: 'USER' },
        TEST_ENV.COOKIE_SIGNING_SECRET,
        3600,
      );
      const request = new Request('https://dinktogo.pages.dev/api/bookings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://dinktogo.pages.dev',
          'X-Requested-With': 'fetch',
          'Idempotency-Key': idempotencyKey,
          Cookie: `${SESSION_COOKIE_NAME}=${sessionCookie}`,
        },
        body: JSON.stringify({
          courtId: 1,
          slotStartsUtc: ['2026-12-10T01:00:00Z'],
        }),
      });

      return {
        request,
        env: TEST_ENV,
        params: {},
        data: {},
        functionPath: '/api/bookings',
        waitUntil: () => {},
        passThroughOnException: () => {},
        next: async () => new Response(),
      } as unknown as Parameters<typeof onRequestPost>[0];
    };

    // Fire two simultaneous requests for the exact same court & slot
    const [ctx1, ctx2] = await Promise.all([
      makeContext(1, 'idem-player-one-0001'),
      makeContext(2, 'idem-player-two-0002'),
    ]);

    const [res1, res2] = await Promise.all([onRequestPost(ctx1), onRequestPost(ctx2)]);
    const statuses = [res1.status, res2.status].sort((a, b) => a - b);

    expect(statuses).toEqual([201, 409]);

    const conflictRes = res1.status === 409 ? res1 : res2;
    const conflictBody = (await conflictRes.json()) as { error: { code: string } };
    expect(conflictBody.error.code).toBe('SLOT_TAKEN');

    // Verify idempotent retry by the winning player does NOT fail or duplicate
    const winnerKey = res1.status === 201 ? 'idem-player-one-0001' : 'idem-player-two-0002';
    const winnerUid = res1.status === 201 ? 1 : 2;
    const retryRes = await onRequestPost(await makeContext(winnerUid, winnerKey));
    expect(retryRes.status).toBe(200);
    const retryBody = (await retryRes.json()) as { idempotentReplay?: boolean };
    expect(retryBody.idempotentReplay).toBe(true);
  });
});

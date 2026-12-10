import { createBookingSchema } from '../../../shared/schemas/booking';
import { requireAuth } from '../../_lib/auth-guard';
import { assertPagesEnv, type PagesEnv } from '../../_lib/env';
import { assertCsrfAndOrigin, errorResponse, jsonResponse, parseJsonBody } from '../../_lib/http';
import { OrdsError, ordsRequest } from '../../_lib/ords';

export interface CreateBookingResult {
  bookingId: number;
  status?: string;
  totalPhp?: number;
  idempotentReplay?: boolean;
}

export const onRequestPost: PagesFunction<PagesEnv> = async (context) => {
  const env = assertPagesEnv(context.env);
  const csrfError = assertCsrfAndOrigin(context.request, env);
  if (csrfError) {
    return csrfError;
  }

  const auth = await requireAuth(context.request, env, {
    allowedRoles: ['USER', 'OWNER', 'ADMIN'],
    requireActiveStatus: true,
    recheckDbStatus: true,
  });
  if (!auth.ok) {
    return auth.response;
  }

  const idempotencyKey = context.request.headers.get('Idempotency-Key')?.trim();
  if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 128) {
    return errorResponse(
      400,
      'IDEMPOTENCY_KEY_REQUIRED',
      'Missing or invalid Idempotency-Key header.',
    );
  }

  const parsed = await parseJsonBody(context.request, createBookingSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  try {
    const { status, data } = await ordsRequest<CreateBookingResult>(env, 'bookings', {
      method: 'POST',
      body: {
        courtId: parsed.data.courtId,
        source: 'USER_REQUEST',
        actorUserId: auth.user.id,
        idempotencyKey,
        slotStartsUtc: parsed.data.slotStartsUtc,
        note: parsed.data.note ?? null,
      },
      // Safe to retry on transient 503 because idempotencyKey deduplicates in DB
      idempotent: true,
    });

    return jsonResponse(data, status === 200 ? 200 : 201);
  } catch (err) {
    if (err instanceof OrdsError) {
      if (err.status === 409) {
        return errorResponse(409, err.code || 'SLOT_TAKEN', err.message);
      }
      if (err.status === 503) {
        return errorResponse(503, 'DB_WAKING_UP', 'Database is waking up. Please retry.');
      }
      return errorResponse(err.status >= 400 ? err.status : 500, err.code, err.message);
    }
    return errorResponse(500, 'BOOKING_FAILED', 'Could not submit your booking request.');
  }
};

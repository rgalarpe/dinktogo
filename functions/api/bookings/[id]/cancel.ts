import { cancelBookingSchema } from '../../../../shared/schemas/booking';
import { requireAuth } from '../../../_lib/auth-guard';
import { assertPagesEnv, type PagesEnv } from '../../../_lib/env';
import { assertCsrfAndOrigin, errorResponse, jsonResponse } from '../../../_lib/http';
import { OrdsError, ordsRequest } from '../../../_lib/ords';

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

  const bookingId = Number(context.params.id);
  if (!Number.isInteger(bookingId) || bookingId <= 0) {
    return errorResponse(400, 'INVALID_BOOKING_ID', 'Invalid booking ID.');
  }

  let reason: string | null = null;
  try {
    const text = await context.request.text();
    if (text.trim().length > 0) {
      const parsed = cancelBookingSchema.safeParse(JSON.parse(text));
      if (parsed.success && parsed.data.reason) {
        reason = parsed.data.reason;
      }
    }
  } catch {
    reason = null;
  }

  try {
    const { data } = await ordsRequest<{
      ok: boolean;
      bookingId: number;
      status: string;
      mode?: string;
      cancelRequestStatus?: string;
    }>(env, `bookings/${bookingId}/cancel`, {
      method: 'POST',
      body: { actorUserId: auth.user.id, reason },
      idempotent: false,
    });
    return jsonResponse(data, 200);
  } catch (err) {
    if (err instanceof OrdsError) {
      return errorResponse(err.status >= 400 ? err.status : 500, err.code, err.message);
    }
    return errorResponse(500, 'CANCEL_FAILED', 'Could not cancel this booking.');
  }
};

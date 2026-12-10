import { submitPaymentProofSchema } from '../../../../shared/schemas/booking';
import { requireAuth } from '../../../_lib/auth-guard';
import { assertPagesEnv, type PagesEnv } from '../../../_lib/env';
import {
  assertCsrfAndOrigin,
  errorResponse,
  jsonResponse,
  parseJsonBody,
} from '../../../_lib/http';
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

  const parsed = await parseJsonBody(context.request, submitPaymentProofSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  try {
    const { data } = await ordsRequest<{ ok: boolean; bookingId: number; paymentStatus: string }>(
      env,
      `bookings/${bookingId}/submit-payment`,
      {
        method: 'POST',
        body: {
          actorUserId: auth.user.id,
          paymentRefLast5: parsed.data.paymentRefLast5 ?? null,
          paymentProofImage: parsed.data.paymentProofImage ?? null,
        },
        idempotent: true,
      },
    );
    return jsonResponse(data, 200);
  } catch (err) {
    if (err instanceof OrdsError) {
      return errorResponse(err.status >= 400 ? err.status : 500, err.code, err.message);
    }
    return errorResponse(500, 'PAYMENT_SUBMIT_FAILED', 'Could not submit payment proof.');
  }
};

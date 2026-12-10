import { cancelDecisionSchema } from '../../../../../shared/schemas/owner';
import { requireOwner } from '../../../../_lib/auth-guard';
import { assertPagesEnv, type PagesEnv } from '../../../../_lib/env';
import {
  assertCsrfAndOrigin,
  errorResponse,
  jsonResponse,
  parseJsonBody,
} from '../../../../_lib/http';
import { OrdsError, ordsRequest } from '../../../../_lib/ords';

export const onRequestPost: PagesFunction<PagesEnv> = async (context) => {
  const env = assertPagesEnv(context.env);
  const csrfError = assertCsrfAndOrigin(context.request, env);
  if (csrfError) {
    return csrfError;
  }

  const auth = await requireOwner(context.request, env);
  if (!auth.ok) {
    return auth.response;
  }

  const bookingId = Number(context.params.id);
  if (!Number.isInteger(bookingId) || bookingId <= 0) {
    return errorResponse(400, 'INVALID_BOOKING_ID', 'Invalid booking ID.');
  }

  const parsed = await parseJsonBody(context.request, cancelDecisionSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const action = parsed.data.decision === 'APPROVE' ? 'APPROVE_CANCEL' : 'DECLINE_CANCEL';

  try {
    const { data } = await ordsRequest<{ ok: boolean; bookingId: number; action: string }>(
      env,
      `owner/bookings/${bookingId}/decide`,
      {
        method: 'POST',
        body: {
          ownerId: auth.user.id,
          action,
          refundRefLast5: parsed.data.refundRefLast5 ?? null,
          refundProofImage: parsed.data.refundProofImage ?? null,
        },
        idempotent: false,
      },
    );
    return jsonResponse(data, 200);
  } catch (err) {
    if (err instanceof OrdsError) {
      return errorResponse(err.status >= 400 ? err.status : 500, err.code, err.message);
    }
    return errorResponse(500, 'CANCEL_DECISION_FAILED', 'Could not process cancellation decision.');
  }
};

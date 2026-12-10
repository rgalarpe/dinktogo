import { courtAvailabilityUpdateSchema } from '../../../../../shared/schemas/owner';
import type { AffectedBookingSummary } from '../../../../../shared/types/api';
import { requireOwner } from '../../../../_lib/auth-guard';
import { assertPagesEnv, type PagesEnv } from '../../../../_lib/env';
import {
  assertCsrfAndOrigin,
  ensureJsonArray,
  errorResponse,
  jsonResponse,
  parseJsonBody,
} from '../../../../_lib/http';
import { OrdsError, ordsRequest } from '../../../../_lib/ords';

export const onRequestPut: PagesFunction<PagesEnv> = async (context) => {
  const env = assertPagesEnv(context.env);
  const csrfError = assertCsrfAndOrigin(context.request, env);
  if (csrfError) {
    return csrfError;
  }

  const auth = await requireOwner(context.request, env);
  if (!auth.ok) {
    return auth.response;
  }

  const courtId = Number(context.params.id);
  if (!Number.isInteger(courtId) || courtId <= 0) {
    return errorResponse(400, 'INVALID_COURT_ID', 'Invalid court ID.');
  }

  const parsed = await parseJsonBody(context.request, courtAvailabilityUpdateSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  try {
    const { data } = await ordsRequest<{
      ok: boolean;
      courtId: number;
      status: string;
      cancelledBookings: number;
    }>(env, `owner/courts/${courtId}/availability`, {
      method: 'PUT',
      body: {
        actorUserId: auth.user.id,
        status: parsed.data.status,
        blockStartUtc: parsed.data.blockStartUtc ?? null,
        blockEndUtc: parsed.data.blockEndUtc ?? null,
        reason: parsed.data.reason ?? null,
        cancelAffected: parsed.data.cancelAffected ?? false,
      },
      idempotent: false,
    });
    return jsonResponse(data, 200);
  } catch (err) {
    if (err instanceof OrdsError) {
      if (err.status === 409 && err.code === 'AFFECTED_BOOKINGS') {
        const body = err.body as { affectedBookings?: unknown } | null;
        return jsonResponse(
          {
            error: {
              code: 'AFFECTED_BOOKINGS',
              message: err.message,
            },
            affectedBookings: ensureJsonArray<AffectedBookingSummary>(body?.affectedBookings),
          },
          409,
        );
      }
      return errorResponse(err.status >= 400 ? err.status : 500, err.code, err.message);
    }
    return errorResponse(500, 'COURT_UPDATE_FAILED', 'Could not update court availability.');
  }
};

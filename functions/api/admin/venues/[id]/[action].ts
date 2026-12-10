import { requireAdmin } from '../../../../_lib/auth-guard';
import { assertPagesEnv, type PagesEnv } from '../../../../_lib/env';
import { assertCsrfAndOrigin, errorResponse, jsonResponse } from '../../../../_lib/http';
import { OrdsError, ordsRequest } from '../../../../_lib/ords';

const ACTION_TO_STATUS: Record<string, 'ACTIVE' | 'PAUSED' | 'REJECTED'> = {
  approve: 'ACTIVE',
  resume: 'ACTIVE',
  pause: 'PAUSED',
  deny: 'REJECTED',
};

export const onRequestPost: PagesFunction<PagesEnv> = async (context) => {
  const env = assertPagesEnv(context.env);
  const csrfError = assertCsrfAndOrigin(context.request, env);
  if (csrfError) {
    return csrfError;
  }

  const auth = await requireAdmin(context.request, env);
  if (!auth.ok) {
    return auth.response;
  }

  const venueId = Number(context.params.id);
  const action = String(context.params.action ?? '').toLowerCase();
  const targetStatus = ACTION_TO_STATUS[action];

  if (!Number.isInteger(venueId) || venueId <= 0) {
    return errorResponse(400, 'INVALID_VENUE_ID', 'Invalid venue ID.');
  }
  if (!targetStatus) {
    return errorResponse(404, 'UNKNOWN_ACTION', 'Unknown venue action.');
  }

  try {
    const { data } = await ordsRequest<{ ok: boolean; venueId: number; status: string }>(
      env,
      `admin/venues/${venueId}/status`,
      {
        method: 'POST',
        body: { actorUserId: auth.user.id, status: targetStatus },
        idempotent: true,
      },
    );
    return jsonResponse(data, 200);
  } catch (err) {
    if (err instanceof OrdsError) {
      return errorResponse(err.status >= 400 ? err.status : 500, err.code, err.message);
    }
    return errorResponse(500, 'VENUE_STATUS_FAILED', 'Could not update venue status.');
  }
};

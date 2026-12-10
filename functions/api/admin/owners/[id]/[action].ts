import { requireAdmin } from '../../../../_lib/auth-guard';
import { assertPagesEnv, type PagesEnv } from '../../../../_lib/env';
import { assertCsrfAndOrigin, errorResponse, jsonResponse } from '../../../../_lib/http';
import { OrdsError, ordsRequest } from '../../../../_lib/ords';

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

  const targetUserId = Number(context.params.id);
  const action = String(context.params.action ?? '').toLowerCase();
  if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
    return errorResponse(400, 'INVALID_OWNER_ID', 'Invalid owner user ID.');
  }
  if (action !== 'approve' && action !== 'reject') {
    return errorResponse(404, 'UNKNOWN_ACTION', 'Action must be approve or reject.');
  }

  try {
    const { data } = await ordsRequest<{ ok: boolean; userId: number; status: string }>(
      env,
      `admin/owners/${targetUserId}/decide`,
      {
        method: 'POST',
        body: { actorUserId: auth.user.id, decision: action.toUpperCase() },
        idempotent: false,
      },
    );
    return jsonResponse(data, 200);
  } catch (err) {
    if (err instanceof OrdsError) {
      return errorResponse(err.status >= 400 ? err.status : 500, err.code, err.message);
    }
    return errorResponse(500, 'OWNER_DECISION_FAILED', 'Could not update owner registration.');
  }
};

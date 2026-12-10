import { adminUserStatusSchema } from '../../../../../shared/schemas/owner';
import { requireAdmin } from '../../../../_lib/auth-guard';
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

  const auth = await requireAdmin(context.request, env);
  if (!auth.ok) {
    return auth.response;
  }

  const userId = Number(context.params.id);
  if (!Number.isInteger(userId) || userId <= 0) {
    return errorResponse(400, 'INVALID_USER_ID', 'Invalid user ID.');
  }

  const parsed = await parseJsonBody(context.request, adminUserStatusSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  try {
    const { data } = await ordsRequest<{ ok: boolean; userId: number; status: string }>(
      env,
      `admin/users/${userId}/status`,
      {
        method: 'POST',
        body: {
          actorUserId: auth.user.id,
          status: parsed.data.status,
        },
        idempotent: true,
      },
    );
    return jsonResponse(data, 200);
  } catch (err) {
    if (err instanceof OrdsError) {
      return errorResponse(err.status >= 400 ? err.status : 500, err.code, err.message);
    }
    return errorResponse(500, 'USER_STATUS_FAILED', 'Could not update account status.');
  }
};

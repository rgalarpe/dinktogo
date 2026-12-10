import { requireAuth } from '../../_lib/auth-guard';
import { assertPagesEnv, type PagesEnv } from '../../_lib/env';
import { assertCsrfAndOrigin, errorResponse, jsonResponse } from '../../_lib/http';
import { OrdsError, ordsRequest } from '../../_lib/ords';

export const onRequestPost: PagesFunction<PagesEnv> = async (context) => {
  const env = assertPagesEnv(context.env);
  const csrfError = assertCsrfAndOrigin(context.request, env);
  if (csrfError) {
    return csrfError;
  }

  const auth = await requireAuth(context.request, env, {
    allowedRoles: ['USER', 'OWNER', 'ADMIN'],
    requireActiveStatus: false,
    recheckDbStatus: false,
  });
  if (!auth.ok) {
    return auth.response;
  }

  try {
    await ordsRequest<{ ok: boolean }>(env, 'notifications/read', {
      method: 'POST',
      body: { actorUserId: auth.user.id },
      idempotent: true,
    });
    return jsonResponse({ ok: true }, 200);
  } catch (err) {
    if (err instanceof OrdsError && err.status === 503) {
      return errorResponse(503, 'DB_WAKING_UP', 'Database is waking up. Please retry.');
    }
    return errorResponse(500, 'NOTIFICATIONS_READ_FAILED', 'Could not mark notifications read.');
  }
};

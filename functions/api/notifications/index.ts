import type { NotificationItem } from '../../../shared/types/api';
import { requireAuth } from '../../_lib/auth-guard';
import { assertPagesEnv, type PagesEnv } from '../../_lib/env';
import { errorResponse, jsonResponse } from '../../_lib/http';
import { OrdsError, ordsRequest } from '../../_lib/ords';

export const onRequestGet: PagesFunction<PagesEnv> = async (context) => {
  const env = assertPagesEnv(context.env);
  const auth = await requireAuth(context.request, env, {
    allowedRoles: ['USER', 'OWNER', 'ADMIN'],
    requireActiveStatus: false,
    recheckDbStatus: false,
  });
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const { data } = await ordsRequest<{ items: NotificationItem[] }>(env, 'notifications', {
      method: 'GET',
      query: { userId: auth.user.id },
      idempotent: true,
    });
    return jsonResponse({ items: data.items ?? [] }, 200);
  } catch (err) {
    if (err instanceof OrdsError && err.status === 503) {
      return errorResponse(503, 'DB_WAKING_UP', 'Database is waking up. Retrying…');
    }
    return errorResponse(500, 'NOTIFICATIONS_FAILED', 'Could not load notifications.');
  }
};

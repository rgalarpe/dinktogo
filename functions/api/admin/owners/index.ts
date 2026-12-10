import type { AdminOwnerRow } from '../../../../shared/types/api';
import { requireAdmin } from '../../../_lib/auth-guard';
import { assertPagesEnv, type PagesEnv } from '../../../_lib/env';
import { ensureJsonArray, errorResponse, jsonResponse } from '../../../_lib/http';
import { OrdsError, ordsRequest } from '../../../_lib/ords';

export const onRequestGet: PagesFunction<PagesEnv> = async (context) => {
  const env = assertPagesEnv(context.env);
  const auth = await requireAdmin(context.request, env);
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const { data } = await ordsRequest<{ items: AdminOwnerRow[] }>(env, 'admin/owners', {
      method: 'GET',
      idempotent: true,
    });
    return jsonResponse({ items: ensureJsonArray<AdminOwnerRow>(data.items) }, 200);
  } catch (err) {
    if (err instanceof OrdsError && err.status === 503) {
      return errorResponse(503, 'DB_WAKING_UP', 'Database is waking up. Retrying…');
    }
    return errorResponse(500, 'ADMIN_OWNERS_FAILED', 'Could not load owner registrations.');
  }
};

import type { OwnerBookingItem } from '../../../shared/types/api';
import { requireAdmin } from '../../_lib/auth-guard';
import { assertPagesEnv, type PagesEnv } from '../../_lib/env';
import { ensureJsonArray, errorResponse, jsonResponse } from '../../_lib/http';
import { OrdsError, ordsRequest } from '../../_lib/ords';

export const onRequestGet: PagesFunction<PagesEnv> = async (context) => {
  const env = assertPagesEnv(context.env);
  const auth = await requireAdmin(context.request, env);
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const { data } = await ordsRequest<{ items: OwnerBookingItem[] }>(env, 'admin/bookings', {
      method: 'GET',
      idempotent: true,
    });
    const items = ensureJsonArray<OwnerBookingItem>(data.items).map((b) => ({
      ...b,
      slotStartsUtc: ensureJsonArray<string>(b.slotStartsUtc),
    }));
    return jsonResponse({ items }, 200);
  } catch (err) {
    if (err instanceof OrdsError && err.status === 503) {
      return errorResponse(503, 'DB_WAKING_UP', 'Database is waking up. Retrying…');
    }
    return errorResponse(500, 'ADMIN_BOOKINGS_FAILED', 'Could not load platform bookings.');
  }
};

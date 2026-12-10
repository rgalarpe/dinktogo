import type { OwnerBookingItem } from '../../../../shared/types/api';
import { requireOwner } from '../../../_lib/auth-guard';
import { assertPagesEnv, type PagesEnv } from '../../../_lib/env';
import { ensureJsonArray, errorResponse, jsonResponse } from '../../../_lib/http';
import { OrdsError, ordsRequest } from '../../../_lib/ords';

export const onRequestGet: PagesFunction<PagesEnv> = async (context) => {
  const env = assertPagesEnv(context.env);
  const auth = await requireOwner(context.request, env);
  if (!auth.ok) {
    return auth.response;
  }

  const url = new URL(context.request.url);
  const status = url.searchParams.get('status')?.trim().toUpperCase() || 'ALL';

  try {
    const { data } = await ordsRequest<{ items: OwnerBookingItem[] }>(env, 'owner/bookings', {
      method: 'GET',
      query: { ownerId: auth.user.id, status },
      idempotent: true,
    });

    const items = ensureJsonArray<OwnerBookingItem>(data.items).map((b) => ({
      ...b,
      slotStartsUtc: ensureJsonArray<string>(b.slotStartsUtc),
    }));
    return jsonResponse({ items }, 200);
  } catch (err) {
    if (err instanceof OrdsError) {
      if (err.status === 503) {
        return errorResponse(503, 'DB_WAKING_UP', 'Database is waking up. Retrying…');
      }
      console.error('[owner/bookings] ORDS error:', err.status, err.code, err.message);
      return errorResponse(err.status >= 400 ? err.status : 500, err.code, err.message);
    }
    console.error('[owner/bookings] Unexpected error:', err instanceof Error ? err.message : err);
    return errorResponse(500, 'OWNER_BOOKINGS_FAILED', 'Could not load venue bookings.');
  }
};

import type { CustomerBooking } from '../../../shared/types/api';
import { requireAuth } from '../../_lib/auth-guard';
import { assertPagesEnv, type PagesEnv } from '../../_lib/env';
import { ensureJsonArray, errorResponse, jsonResponse } from '../../_lib/http';
import { OrdsError, ordsRequest } from '../../_lib/ords';

export const onRequestGet: PagesFunction<PagesEnv> = async (context) => {
  const env = assertPagesEnv(context.env);
  const auth = await requireAuth(context.request, env, {
    allowedRoles: ['USER', 'OWNER', 'ADMIN'],
    requireActiveStatus: false,
    recheckDbStatus: true,
  });
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const { data } = await ordsRequest<{ items: CustomerBooking[] }>(env, 'bookings/mine', {
      method: 'GET',
      query: { userId: auth.user.id },
      idempotent: true,
    });
    const items = ensureJsonArray<CustomerBooking>(data.items).map((b) => ({
      ...b,
      slotStartsUtc: ensureJsonArray<string>(b.slotStartsUtc),
    }));
    return jsonResponse({ items }, 200);
  } catch (err) {
    if (err instanceof OrdsError && err.status === 503) {
      return errorResponse(503, 'DB_WAKING_UP', 'Database is waking up. Retrying…');
    }
    return errorResponse(500, 'BOOKINGS_FETCH_FAILED', 'Could not load your bookings.');
  }
};

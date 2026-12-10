import { getManilaDayUtcBounds, getTodayManilaDate } from '../../../shared/domain/slots';
import type { OwnerScheduleCourt } from '../../../shared/types/api';
import { requireOwner } from '../../_lib/auth-guard';
import { assertPagesEnv, type PagesEnv } from '../../_lib/env';
import { ensureJsonArray, errorResponse, jsonResponse } from '../../_lib/http';
import { OrdsError, ordsRequest } from '../../_lib/ords';

export const onRequestGet: PagesFunction<PagesEnv> = async (context) => {
  const env = assertPagesEnv(context.env);
  const auth = await requireOwner(context.request, env);
  if (!auth.ok) {
    return auth.response;
  }

  const url = new URL(context.request.url);
  const dateStr = url.searchParams.get('date')?.trim() || getTodayManilaDate();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return errorResponse(400, 'INVALID_DATE', 'Date must use YYYY-MM-DD format.');
  }

  const { fromUtc, toUtc } = getManilaDayUtcBounds(dateStr);

  try {
    const { data } = await ordsRequest<{ items: OwnerScheduleCourt[] }>(env, 'owner/schedule', {
      method: 'GET',
      query: { ownerId: auth.user.id, fromUtc, toUtc },
      idempotent: true,
    });

    const items = ensureJsonArray<OwnerScheduleCourt>(data.items).map((court) => ({
      ...court,
      slots: ensureJsonArray(court.slots),
      blocks: ensureJsonArray(court.blocks),
    }));

    return jsonResponse({ date: dateStr, items }, 200);
  } catch (err) {
    if (err instanceof OrdsError && err.status === 503) {
      return errorResponse(503, 'DB_WAKING_UP', 'Database is waking up. Retrying…');
    }
    return errorResponse(500, 'SCHEDULE_FAILED', 'Could not load court schedule.');
  }
};

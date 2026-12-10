import type { VenueDetail } from '../../../shared/types/api';
import { assertPagesEnv, type PagesEnv } from '../../_lib/env';
import { ensureJsonArray, errorResponse, jsonResponse } from '../../_lib/http';
import { OrdsError, ordsRequest } from '../../_lib/ords';

const VENUE_PARAM_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/i;

export const onRequestGet: PagesFunction<PagesEnv> = async (context) => {
  const env = assertPagesEnv(context.env);
  const rawParam = String(context.params.id ?? '').trim();
  if (!rawParam || rawParam.length > 220 || !VENUE_PARAM_RE.test(rawParam)) {
    return errorResponse(400, 'INVALID_VENUE_ID', 'Invalid venue identifier.');
  }

  try {
    const { data } = await ordsRequest<VenueDetail>(env, `venues/${encodeURIComponent(rawParam)}`, {
      method: 'GET',
      idempotent: true,
    });
    return jsonResponse(
      {
        ...data,
        courts: ensureJsonArray(data.courts),
      },
      200,
    );
  } catch (err) {
    if (err instanceof OrdsError) {
      if (err.status === 404) {
        return errorResponse(404, 'VENUE_NOT_FOUND', 'Venue not found or currently unavailable.');
      }
      if (err.status === 503) {
        return errorResponse(503, 'DB_WAKING_UP', 'Database is waking up. Retrying…');
      }
    }
    return errorResponse(500, 'VENUE_FETCH_FAILED', 'Could not load venue details.');
  }
};

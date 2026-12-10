import type { VenueDetail } from '../../../shared/types/api';
import { assertPagesEnv, type PagesEnv } from '../../_lib/env';
import { ensureJsonArray, errorResponse, jsonResponse } from '../../_lib/http';
import { OrdsError, ordsRequest } from '../../_lib/ords';

export const onRequestGet: PagesFunction<PagesEnv> = async (context) => {
  const env = assertPagesEnv(context.env);
  const id = Number(context.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return errorResponse(400, 'INVALID_VENUE_ID', 'Venue ID must be a positive integer.');
  }

  try {
    const { data } = await ordsRequest<VenueDetail>(env, `venues/${id}`, {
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

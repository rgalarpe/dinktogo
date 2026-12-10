import {
  getManilaDayUtcBounds,
  getTodayManilaDate,
  isDateWithinBookingWindow,
} from '../../../../shared/domain/slots';
import type { CourtAvailabilityApiResponse } from '../../../../shared/types/api';
import { assertPagesEnv, type PagesEnv } from '../../../_lib/env';
import { ensureJsonArray, errorResponse, jsonResponse } from '../../../_lib/http';
import { OrdsError, ordsRequest } from '../../../_lib/ords';

export const onRequestGet: PagesFunction<PagesEnv> = async (context) => {
  const env = assertPagesEnv(context.env);
  const courtId = Number(context.params.id);
  if (!Number.isInteger(courtId) || courtId <= 0) {
    return errorResponse(400, 'INVALID_COURT_ID', 'Court ID must be a positive integer.');
  }

  const url = new URL(context.request.url);
  const dateParam = url.searchParams.get('date')?.trim() || getTodayManilaDate();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
    return errorResponse(400, 'INVALID_DATE', 'Date must use YYYY-MM-DD format.');
  }
  if (!isDateWithinBookingWindow(dateParam)) {
    return errorResponse(
      400,
      'DATE_OUT_OF_RANGE',
      'Bookings are available from today up to 30 days ahead.',
    );
  }

  const { fromUtc, toUtc } = getManilaDayUtcBounds(dateParam);

  try {
    const { data } = await ordsRequest<CourtAvailabilityApiResponse>(
      env,
      `courts/${courtId}/availability`,
      {
        method: 'GET',
        query: { fromUtc, toUtc },
        idempotent: true,
      },
    );
    return jsonResponse(
      {
        date: dateParam,
        ...data,
        occupiedSlots: ensureJsonArray(data.occupiedSlots),
        blocks: ensureJsonArray(data.blocks),
      },
      200,
    );
  } catch (err) {
    if (err instanceof OrdsError) {
      if (err.status === 404) {
        return errorResponse(404, 'COURT_NOT_FOUND', 'Court not found or venue inactive.');
      }
      if (err.status === 503) {
        return errorResponse(503, 'DB_WAKING_UP', 'Database is waking up. Retrying…');
      }
    }
    return errorResponse(500, 'AVAILABILITY_FAILED', 'Could not load court availability.');
  }
};

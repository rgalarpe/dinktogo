import { Temporal } from 'temporal-polyfill';
import { getManilaDayUtcBounds, getTodayManilaDate } from '../../../shared/domain/slots';
import type {
  CourtItem,
  DailyBookingPoint,
  OwnerDashboardResponse,
  OwnerVenueItem,
} from '../../../shared/types/api';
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

  const todayStr = getTodayManilaDate();
  const { fromUtc, toUtc } = getManilaDayUtcBounds(todayStr);
  const days14Start = Temporal.PlainDate.from(todayStr).subtract({ days: 13 }).toString();
  const { fromUtc: days14FromUtc } = getManilaDayUtcBounds(days14Start);

  try {
    const { data } = await ordsRequest<OwnerDashboardResponse>(env, 'owner/dashboard', {
      method: 'GET',
      query: {
        ownerId: auth.user.id,
        fromUtc,
        toUtc,
        days14FromUtc,
      },
      idempotent: true,
    });

    const venues = ensureJsonArray<OwnerVenueItem>(data.venues).map((v) => ({
      ...v,
      courts: ensureJsonArray<CourtItem>(v.courts),
    }));

    return jsonResponse(
      {
        todayBookedRevenuePhp: Number(data.todayBookedRevenuePhp ?? 0),
        todayBookedHours: Number(data.todayBookedHours ?? 0),
        todayAvailableHours: Number(data.todayAvailableHours ?? 0),
        pendingCount: Number(data.pendingCount ?? 0),
        nextCheckIn: data.nextCheckIn ?? null,
        dailyBookings: ensureJsonArray<DailyBookingPoint>(data.dailyBookings),
        venues,
      },
      200,
    );
  } catch (err) {
    if (err instanceof OrdsError && err.status === 503) {
      return errorResponse(503, 'DB_WAKING_UP', 'Database is waking up. Retrying…');
    }
    return errorResponse(500, 'OWNER_DASHBOARD_FAILED', 'Could not load owner dashboard.');
  }
};

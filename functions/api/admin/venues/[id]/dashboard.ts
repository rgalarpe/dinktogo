import { Temporal } from 'temporal-polyfill';
import { getManilaDayUtcBounds, getTodayManilaDate } from '../../../../../shared/domain/slots';
import type {
  CourtItem,
  DailyBookingPoint,
  OwnerBookingItem,
  OwnerDashboardResponse,
  OwnerScheduleCourt,
  OwnerVenueItem,
} from '../../../../../shared/types/api';
import { requireAdmin } from '../../../../_lib/auth-guard';
import { assertPagesEnv, type PagesEnv } from '../../../../_lib/env';
import { ensureJsonArray, errorResponse, jsonResponse } from '../../../../_lib/http';
import { OrdsError, ordsRequest } from '../../../../_lib/ords';

interface RawDrilldown {
  venueName: { v?: string } | string;
  dashboard: OwnerDashboardResponse;
  schedule: OwnerScheduleCourt[];
  bookings: OwnerBookingItem[];
}

export const onRequestGet: PagesFunction<PagesEnv> = async (context) => {
  const env = assertPagesEnv(context.env);
  const auth = await requireAdmin(context.request, env);
  if (!auth.ok) {
    return auth.response;
  }

  const venueId = Number(context.params.id);
  if (!Number.isInteger(venueId) || venueId <= 0) {
    return errorResponse(400, 'INVALID_VENUE_ID', 'Invalid venue ID.');
  }

  const todayStr = getTodayManilaDate();
  const { fromUtc, toUtc } = getManilaDayUtcBounds(todayStr);
  const days14Start = Temporal.PlainDate.from(todayStr).subtract({ days: 13 }).toString();
  const { fromUtc: days14FromUtc } = getManilaDayUtcBounds(days14Start);

  try {
    const { data } = await ordsRequest<RawDrilldown>(env, `admin/venues/${venueId}/dashboard`, {
      method: 'GET',
      query: { fromUtc, toUtc, days14FromUtc },
      idempotent: true,
    });

    const venueName =
      typeof data.venueName === 'string' ? data.venueName : (data.venueName?.v ?? 'Venue');

    const venues = ensureJsonArray<OwnerVenueItem>(data.dashboard?.venues).map((v) => ({
      ...v,
      courts: ensureJsonArray<CourtItem>(v.courts),
    }));

    const schedule = ensureJsonArray<OwnerScheduleCourt>(data.schedule).map((c) => ({
      ...c,
      slots: ensureJsonArray(c.slots),
      blocks: ensureJsonArray(c.blocks),
    }));

    const bookings = ensureJsonArray<OwnerBookingItem>(data.bookings).map((b) => ({
      ...b,
      slotStartsUtc: ensureJsonArray<string>(b.slotStartsUtc),
    }));

    return jsonResponse(
      {
        venueName,
        dashboard: {
          todayBookedRevenuePhp: Number(data.dashboard?.todayBookedRevenuePhp ?? 0),
          todayBookedHours: Number(data.dashboard?.todayBookedHours ?? 0),
          todayAvailableHours: Number(data.dashboard?.todayAvailableHours ?? 0),
          pendingCount: Number(data.dashboard?.pendingCount ?? 0),
          nextCheckIn: data.dashboard?.nextCheckIn ?? null,
          dailyBookings: ensureJsonArray<DailyBookingPoint>(data.dashboard?.dailyBookings),
          venues,
        },
        schedule,
        bookings,
      },
      200,
    );
  } catch (err) {
    if (err instanceof OrdsError) {
      return errorResponse(err.status >= 400 ? err.status : 500, err.code, err.message);
    }
    return errorResponse(500, 'DRILLDOWN_FAILED', 'Could not load venue dashboard.');
  }
};

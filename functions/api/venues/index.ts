import type { VenueStatus, VenueSummary } from '../../../shared/types/api';
import { assertPagesEnv, type PagesEnv } from '../../_lib/env';
import { errorResponse, jsonResponse } from '../../_lib/http';
import { OrdsError, ordsRequest } from '../../_lib/ords';

interface RawOrdsVenueRow {
  id: number;
  slug?: string;
  name: string;
  address: string;
  city: string;
  status: VenueStatus;
  openHour?: number;
  openhour?: number;
  closeHour?: number;
  closehour?: number;
  paymentInstructions?: string;
  paymentinstructions?: string;
  courtCount?: number;
  courtcount?: number;
  minRatePhp?: number | null;
  minratephp?: number | null;
  maxRatePhp?: number | null;
  maxratephp?: number | null;
}

function normalizeVenueRow(row: RawOrdsVenueRow): VenueSummary {
  return {
    id: Number(row.id),
    slug: row.slug ?? String(row.id),
    name: row.name,
    address: row.address,
    city: row.city,
    status: row.status,
    openHour: Number(row.openHour ?? row.openhour ?? 6),
    closeHour: Number(row.closeHour ?? row.closehour ?? 22),
    paymentInstructions: row.paymentInstructions ?? row.paymentinstructions ?? '',
    courtCount: Number(row.courtCount ?? row.courtcount ?? 0),
    minRatePhp: row.minRatePhp ?? row.minratephp ?? null,
    maxRatePhp: row.maxRatePhp ?? row.maxratephp ?? null,
  };
}

export const onRequestGet: PagesFunction<PagesEnv> = async (context) => {
  const env = assertPagesEnv(context.env);
  const url = new URL(context.request.url);
  const q = url.searchParams.get('q')?.trim() || undefined;

  try {
    const { data } = await ordsRequest<{ items: RawOrdsVenueRow[] }>(env, 'venues', {
      method: 'GET',
      query: { q },
      idempotent: true,
    });
    const items = (data.items ?? []).map(normalizeVenueRow);
    return jsonResponse({ items }, 200);
  } catch (err) {
    if (err instanceof OrdsError && err.status === 503) {
      return errorResponse(503, 'DB_WAKING_UP', 'Database is waking up. Please try again shortly.');
    }
    return errorResponse(500, 'VENUES_FETCH_FAILED', 'Could not load venues right now.');
  }
};

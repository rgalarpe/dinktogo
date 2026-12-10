import { formatPhp } from '@shared/domain/metrics';
import {
  formatManilaDateLabel,
  getBookableDatesManila,
  getTodayManilaDate,
} from '@shared/domain/slots';
import type { VenueSummary } from '@shared/types/api';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { DbWakingNotice } from '@/components/ui/DbWakingNotice';
import { ApiError, apiFetch } from '@/lib/api-client';

function formatHourRange(openHour: number, closeHour: number): string {
  const fmt = (h: number) => {
    const suffix = h >= 12 && h < 24 ? 'PM' : 'AM';
    const hour12 = h % 12 === 0 ? 12 : h % 12;
    return `${String(hour12).padStart(2, '0')}:00 ${suffix}`;
  };
  return `${fmt(openHour)} – ${fmt(closeHour)}`;
}

export function HomePage() {
  const [venues, setVenues] = useState<VenueSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [wakingDb, setWakingDb] = useState(false);
  const [wakingAttempt, setWakingAttempt] = useState(1);
  const [error, setError] = useState<string | null>(null);

  const bookableDates = useMemo(() => getBookableDatesManila(), []);
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayManilaDate());
  const [searchQuery, setSearchQuery] = useState('');
  const [venuePage, setVenuePage] = useState(1);
  const VENUES_PER_PAGE = 8;

  const loadVenues = useCallback(async (signal?: AbortSignal) => {
    setError(null);
    setWakingDb(false);
    try {
      const data = await apiFetch<{ items: VenueSummary[] }>('/api/venues', {
        method: 'GET',
        signal,
        onWakingDb: (attempt) => {
          setWakingDb(true);
          setWakingAttempt(attempt);
        },
      });
      setVenues(data.items ?? []);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Could not load CDO venues.');
    } finally {
      setWakingDb(false);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadVenues(controller.signal);
    return () => controller.abort();
  }, [loadVenues]);

  const filteredVenues = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return venues;
    }
    return venues.filter(
      (v) => v.name.toLowerCase().includes(q) || v.address.toLowerCase().includes(q),
    );
  }, [venues, searchQuery]);

  useEffect(() => {
    setVenuePage(1);
  }, [searchQuery]);

  const totalVenuePages = Math.max(1, Math.ceil(filteredVenues.length / VENUES_PER_PAGE));
  const safeVenuePage = Math.min(venuePage, totalVenuePages);
  const paginatedVenues = useMemo(() => {
    const start = (safeVenuePage - 1) * VENUES_PER_PAGE;
    return filteredVenues.slice(start, start + VENUES_PER_PAGE);
  }, [filteredVenues, safeVenuePage]);

  return (
    <>
      <section className="page-header-block" aria-labelledby="hero-heading">
        <h1 id="hero-heading" className="page-title-xl">
          GRAB A PADDLE.<br />
          CLAIM YOUR COURT!
        </h1>

        <p className="page-subtitle">
          Browse pickleball courts across Cagayan de Oro—search by venue name or street address,
          pick your play date, hold your slot, and pay directly at the venue once approved.
        </p>
      </section>

      <DbWakingNotice visible={wakingDb} attempt={wakingAttempt} />

      <section className="brutal-card" aria-label="Search venues and date">
        <div className="brutal-card-header">
          <h2>CDO Quick Court Finder</h2>
          <span className="mono-metric" style={{ fontSize: 'var(--text-mono-sm)' }}>
            {filteredVenues.length} {filteredVenues.length === 1 ? 'VENUE' : 'VENUES'} MATCHING
          </span>
        </div>

        <div className="filter-bar">
          <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
            <label htmlFor="venue-search" className="field-label">
              Search Venue or Address
            </label>
            <input
              id="venue-search"
              type="search"
              className="brutal-input"
              placeholder="e.g. Limketkai, CM Recto, Upper Balulang, Carmen…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
            <label htmlFor="home-date" className="field-label">
              Play Date (Asia/Manila: UTC+8)
            </label>
            <select
              id="home-date"
              className="brutal-input mono-metric"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
            >
              {bookableDates.map((d) => (
                <option key={d} value={d}>
                  {formatManilaDateLabel(d)} ({d})
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {error && (
        <div className="form-alert form-alert--error" role="alert">
          <p>{error}</p>
          <button
            type="button"
            className="brutal-btn brutal-btn--primary"
            style={{ marginBlockStart: '0.75rem' }}
            onClick={() => void loadVenues()}
          >
            Retry
          </button>
        </div>
      )}

      <section aria-labelledby="venues-list-heading" style={{ display: 'grid', gap: '1.5rem' }}>
        <div className="brutal-card-header">
          <h2 id="venues-list-heading" className="page-title-lg">
            ACTIVE VENUES
          </h2>
        </div>

        {loading ? (
          <div className="card-grid" aria-busy="true" aria-label="Loading venues">
            <div className="skeleton-card" />
            <div className="skeleton-card" />
            <div className="skeleton-card" />
          </div>
        ) : filteredVenues.length === 0 ? (
          <div className="brutal-card">
            <p>
              No active venues matched &ldquo;{searchQuery}&rdquo;. Try another venue name or street
              address.
            </p>
          </div>
        ) : (
          <>
            <div className="card-grid">
              {paginatedVenues.map((venue) => {
                const rateText =
                  venue.minRatePhp && venue.maxRatePhp
                    ? venue.minRatePhp === venue.maxRatePhp
                      ? `${formatPhp(venue.minRatePhp)}/HR`
                      : `${formatPhp(venue.minRatePhp)} – ${formatPhp(venue.maxRatePhp)}/HR`
                    : 'Rates inside';

                return (
                  <article key={venue.id} className="brutal-card">
                    <div className="brutal-card-header">
                      <h3>{venue.name}</h3>
                      <span className="brutal-badge brutal-badge--secondary">
                        {venue.courtCount} {venue.courtCount === 1 ? 'COURT' : 'COURTS'}
                      </span>
                    </div>

                    <p style={{ color: 'var(--color-on-surface-muted)' }}>{venue.address}</p>

                    <div
                      className="mono-metric"
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'space-between',
                        gap: '0.5rem',
                        fontWeight: 700,
                      }}
                    >
                      <span>{rateText}</span>
                      <span>{formatHourRange(venue.openHour, venue.closeHour)}</span>
                    </div>

                    <div style={{ marginBlockStart: 'auto', paddingBlockStart: '0.5rem' }}>
                      <Link
                        to={`/venues/${encodeURIComponent(venue.slug || String(venue.id))}?date=${encodeURIComponent(selectedDate)}`}
                        className="brutal-btn brutal-btn--primary"
                        style={{ inlineSize: '100%' }}
                      >
                        View Availability
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>

            {totalVenuePages > 1 && (
              <nav className="pagination-bar" aria-label="Venues pagination">
                <button
                  type="button"
                  className="brutal-btn brutal-btn--sm"
                  disabled={safeVenuePage <= 1}
                  onClick={() => setVenuePage((p) => Math.max(1, p - 1))}
                >
                  &larr; Previous
                </button>
                <span className="mono-metric" style={{ fontSize: 'var(--text-mono-sm)' }}>
                  PAGE {safeVenuePage} OF {totalVenuePages} ({filteredVenues.length} VENUES)
                </span>
                <button
                  type="button"
                  className="brutal-btn brutal-btn--sm"
                  disabled={safeVenuePage >= totalVenuePages}
                  onClick={() => setVenuePage((p) => Math.min(totalVenuePages, p + 1))}
                >
                  Next &rarr;
                </button>
              </nav>
            )}
          </>
        )}
      </section>
    </>
  );
}

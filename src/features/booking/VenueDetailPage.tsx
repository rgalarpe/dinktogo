import { formatPhp, formatSurfaceType } from '@shared/domain/metrics';
import {
  areSlotsConsecutiveHours,
  buildCourtDaySlots,
  formatManilaDateLabel,
  formatManilaTime,
  getBookableDatesManila,
  getTodayManilaDate,
  isDateWithinBookingWindow,
  MAX_BOOKING_HOURS,
  type AvailabilitySlot,
} from '@shared/domain/slots';
import type { CourtAvailabilityApiResponse, VenueDetail } from '@shared/types/api';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { DbWakingNotice } from '@/components/ui/DbWakingNotice';
import { ModalDialog } from '@/components/ui/ModalDialog';
import { useAuth } from '@/features/auth/AuthContext';
import { ApiError, apiFetch } from '@/lib/api-client';

interface CourtWithSlots {
  courtId: number;
  code: string;
  name: string;
  surfaceType: string;
  hourlyRatePhp: number;
  slots: AvailabilitySlot[];
}

interface BookingSuccessState {
  bookingId: number;
  courtCode: string;
  totalPhp: number;
  slotStartsUtc: string[];
}

export function VenueDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();

  const bookableDates = useMemo(() => getBookableDatesManila(), []);
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const fromQuery = searchParams.get('date');
    if (fromQuery && isDateWithinBookingWindow(fromQuery)) {
      return fromQuery;
    }
    return getTodayManilaDate();
  });

  const [venue, setVenue] = useState<VenueDetail | null>(null);
  const [courtAvailability, setCourtAvailability] = useState<
    Record<number, CourtAvailabilityApiResponse>
  >({});
  const [loading, setLoading] = useState(true);
  const [wakingDb, setWakingDb] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Selection state: 1..3 consecutive hours on a single court
  const [selectedCourtId, setSelectedCourtId] = useState<number | null>(null);
  const [selectedSlots, setSelectedSlots] = useState<string[]>([]);

  // Booking dialog state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [bookingSuccess, setBookingSuccess] = useState<BookingSuccessState | null>(null);

  const loadVenueAndAvailability = useCallback(
    async (dateStr: string, signal?: AbortSignal) => {
      if (!id) {
        return;
      }
      setError(null);
      try {
        const venueData = await apiFetch<VenueDetail>(`/api/venues/${encodeURIComponent(id)}`, {
          method: 'GET',
          signal,
          onWakingDb: () => setWakingDb(true),
        });
        setVenue(venueData);

        const responses = await Promise.all(
          venueData.courts.map((c) =>
            apiFetch<CourtAvailabilityApiResponse>(
              `/api/courts/${c.id}/availability?date=${encodeURIComponent(dateStr)}`,
              {
                method: 'GET',
                signal,
                onWakingDb: () => setWakingDb(true),
              },
            ),
          ),
        );

        const nextMap: Record<number, CourtAvailabilityApiResponse> = {};
        for (const resp of responses) {
          nextMap[resp.court.id] = resp;
        }
        setCourtAvailability(nextMap);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setError(err instanceof ApiError ? err.message : 'Could not load venue availability.');
      } finally {
        setWakingDb(false);
        setLoading(false);
      }
    },
    [id],
  );

  // Initial load & date changes
  useEffect(() => {
    const controller = new AbortController();
    setSelectedCourtId(null);
    setSelectedSlots([]);
    void loadVenueAndAvailability(selectedDate, controller.signal);
    return () => controller.abort();
  }, [selectedDate, loadVenueAndAvailability]);

  // Free-tier friendly refresh: on window focus + 30s interval ONLY while tab is visible
  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState === 'visible') {
        void loadVenueAndAvailability(selectedDate);
      }
    };
    window.addEventListener('focus', onFocus);

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadVenueAndAvailability(selectedDate);
      }
    }, 30_000);

    return () => {
      window.removeEventListener('focus', onFocus);
      window.clearInterval(timer);
    };
  }, [selectedDate, loadVenueAndAvailability]);

  const courtsWithSlots: CourtWithSlots[] = useMemo(() => {
    if (!venue) {
      return [];
    }
    return venue.courts.map((c) => {
      const avail = courtAvailability[c.id];
      const slots = buildCourtDaySlots({
        dateStr: selectedDate,
        openHour: venue.openHour,
        closeHour: venue.closeHour,
        courtStatus: c.status,
        occupiedSlots: avail?.occupiedSlots ?? [],
        blocks: avail?.blocks ?? [],
      });
      return {
        courtId: c.id,
        code: c.code,
        name: c.name,
        surfaceType: c.surfaceType,
        hourlyRatePhp: c.hourlyRatePhp,
        slots,
      };
    });
  }, [venue, courtAvailability, selectedDate]);

  const timeRows = useMemo(() => {
    return courtsWithSlots[0]?.slots ?? [];
  }, [courtsWithSlots]);

  const handleSlotToggle = (courtId: number, slot: AvailabilitySlot) => {
    if (slot.state !== 'AVAILABLE') {
      return;
    }
    setBookingError(null);

    // Switching courts resets selection to this slot
    if (selectedCourtId !== courtId) {
      setSelectedCourtId(courtId);
      setSelectedSlots([slot.slotStartUtc]);
      return;
    }

    // Deselect if already selected
    if (selectedSlots.includes(slot.slotStartUtc)) {
      const next = selectedSlots.filter((s) => s !== slot.slotStartUtc);
      if (next.length === 0) {
        setSelectedCourtId(null);
        setSelectedSlots([]);
      } else if (areSlotsConsecutiveHours(next)) {
        setSelectedSlots(next);
      } else {
        // Removing middle slot keeps only the clicked-after reset
        setSelectedSlots([]);
        setSelectedCourtId(null);
      }
      return;
    }

    const candidate = [...selectedSlots, slot.slotStartUtc].sort();
    if (candidate.length <= MAX_BOOKING_HOURS && areSlotsConsecutiveHours(candidate)) {
      setSelectedSlots(candidate);
    } else {
      // Start fresh selection from this slot if non-consecutive or > 3 hours
      setSelectedSlots([slot.slotStartUtc]);
    }
  };

  const selectedCourt = venue?.courts.find((c) => c.id === selectedCourtId) ?? null;
  const estimatedTotal = selectedCourt ? selectedCourt.hourlyRatePhp * selectedSlots.length : 0;

  const handleConfirmBooking = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedCourt || selectedSlots.length === 0) {
      return;
    }

    setSubmitting(true);
    setBookingError(null);

    const idempotencyKey =
      typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `bk-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;

    try {
      const res = await apiFetch<{ bookingId: number; totalPhp?: number }>('/api/bookings', {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: {
          courtId: selectedCourt.id,
          slotStartsUtc: selectedSlots,
          note: note.trim() || undefined,
        },
      });

      setBookingSuccess({
        bookingId: res.bookingId,
        courtCode: selectedCourt.code,
        totalPhp: res.totalPhp ?? estimatedTotal,
        slotStartsUtc: selectedSlots,
      });
      setSelectedCourtId(null);
      setSelectedSlots([]);
      setNote('');
      void loadVenueAndAvailability(selectedDate);
    } catch (err) {
      if (err instanceof ApiError) {
        setBookingError(err.message);
        if (err.status === 409) {
          // Refresh grid immediately so the player sees the taken slot
          setSelectedCourtId(null);
          setSelectedSlots([]);
          void loadVenueAndAvailability(selectedDate);
        }
      } else {
        setBookingError('Could not submit your booking request. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="brutal-card" role="status" aria-live="polite">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <span className="spinner" aria-hidden="true" />
          <span className="mono-metric">LOADING VENUE AVAILABILITY…</span>
        </div>
      </div>
    );
  }

  if (error || !venue) {
    return (
      <section className="brutal-card" role="alert">
        <h1>Venue Unavailable</h1>
        <p>{error ?? 'This venue could not be found.'}</p>
        <div>
          <Link to="/" className="brutal-btn brutal-btn--primary">
            Back to CDO Venues
          </Link>
        </div>
      </section>
    );
  }

  return (
    <>
      <div className="page-header-block">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
          <Link to="/" className="mono-metric">
            ← ALL CDO VENUES
          </Link>
        </div>

        <h1 className="page-title-lg">{venue.name}</h1>
        <p className="page-subtitle">{venue.address}</p>
      </div>

      <DbWakingNotice visible={wakingDb} />

      <div className="payment-disclaimer" role="note">
        <strong>Payment Note:</strong> Online payment is coming soon. For now, payment is arranged
        directly with the venue after the court owner approves your booking request.
      </div>

      {/* Date picker & legend */}
      <section className="brutal-card" aria-label="Select date and legend">
        <div className="filter-bar">
          <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
            <label htmlFor="booking-date" className="field-label">
              Booking Date (Asia/Manila)
            </label>
            <select
              id="booking-date"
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

          <div className="slot-legend" aria-label="Slot status legend">
            <span className="brutal-badge">OPEN</span>
            <span className="brutal-badge brutal-badge--primary">SELECTED</span>
            <span className="brutal-badge brutal-badge--secondary">HELD / PENDING</span>
            <span className="brutal-badge brutal-badge--muted">BOOKED</span>
            <span className="brutal-badge brutal-badge--tertiary">LOCKED / MAINT</span>
          </div>
        </div>
      </section>

      {bookingError && !dialogOpen && (
        <div className="form-alert form-alert--error" role="alert">
          {bookingError}
        </div>
      )}

      {/* Court x Hour Availability Matrix */}
      <section aria-labelledby="matrix-heading" style={{ display: 'grid', gap: '1rem' }}>
        <div className="brutal-card-header">
          <h2 id="matrix-heading">COURT AVAILABILITY MATRIX</h2>
          <span className="mono-metric" style={{ fontSize: 'var(--text-mono-sm)' }}>
            SELECT 1–{MAX_BOOKING_HOURS} CONSECUTIVE HOURS ON ONE COURT
          </span>
        </div>

        <div
          className="matrix-scroller"
          role="region"
          aria-label="Scrollable court availability grid"
        >
          <table className="matrix-table">
            <thead>
              <tr>
                <th scope="col" className="matrix-time-col">
                  TIME (PHT)
                </th>
                {courtsWithSlots.map((court) => (
                  <th key={court.courtId} scope="col">
                    <div>{court.code}</div>
                    <div style={{ fontWeight: 500 }}>{formatPhp(court.hourlyRatePhp)}/HR</div>
                    <div style={{ fontSize: '0.65rem', color: 'var(--color-on-surface-muted)' }}>
                      {formatSurfaceType(court.surfaceType)}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {timeRows.map((rowSlot, rowIdx) => (
                <tr key={rowSlot.slotStartUtc}>
                  <th scope="row" className="matrix-time-col">
                    {rowSlot.label}
                  </th>
                  {courtsWithSlots.map((court) => {
                    const slot = court.slots[rowIdx];
                    if (!slot) {
                      return <td key={court.courtId}>—</td>;
                    }
                    const isSelected =
                      selectedCourtId === court.courtId &&
                      selectedSlots.includes(slot.slotStartUtc);

                    const stateClass = isSelected
                      ? 'slot-btn--selected'
                      : `slot-btn--${slot.state.toLowerCase()}`;

                    const stateLabel = isSelected
                      ? 'SELECTED'
                      : slot.state === 'AVAILABLE'
                        ? formatPhp(court.hourlyRatePhp)
                        : slot.state === 'PENDING'
                          ? 'HELD'
                          : slot.state;

                    return (
                      <td key={court.courtId}>
                        <button
                          type="button"
                          className={`slot-btn ${stateClass}`}
                          disabled={slot.state !== 'AVAILABLE'}
                          aria-pressed={isSelected}
                          aria-label={`${court.code} at ${slot.label}: ${stateLabel}`}
                          onClick={() => handleSlotToggle(court.courtId, slot)}
                        >
                          <span>{stateLabel}</span>
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Sticky Checkout Bar */}
      {selectedCourt && selectedSlots.length > 0 && (
        <div className="checkout-bar" role="region" aria-label="Selected court summary">
          <div>
            <strong className="mono-metric">
              {selectedCourt.code} · {selectedSlots.length}{' '}
              {selectedSlots.length === 1 ? 'HOUR' : 'HOURS'} · {formatPhp(estimatedTotal)}
            </strong>
            <p className="field-hint">
              {formatManilaDateLabel(selectedDate)} ·{' '}
              {selectedSlots.map((s) => formatManilaTime(s)).join(', ')}
            </p>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
            <button
              type="button"
              className="brutal-btn"
              onClick={() => {
                setSelectedCourtId(null);
                setSelectedSlots([]);
              }}
            >
              Clear
            </button>
            {user ? (
              <button
                type="button"
                className="brutal-btn brutal-btn--primary"
                onClick={() => {
                  setBookingSuccess(null);
                  setBookingError(null);
                  setDialogOpen(true);
                }}
              >
                Request Booking
              </button>
            ) : (
              <Link to="/signin" className="brutal-btn brutal-btn--primary">
                Sign In to Book
              </Link>
            )}
          </div>
        </div>
      )}

      {/* Booking Request / Confirmation Native <dialog> */}
      <ModalDialog
        open={dialogOpen}
        title={bookingSuccess ? 'Booking Request Submitted!' : 'Confirm Booking Request'}
        onClose={() => {
          setDialogOpen(false);
          setBookingSuccess(null);
        }}
      >
        {bookingSuccess ? (
          <div className="form-stack">
            <div className="form-alert form-alert--success" role="status">
              <strong>
                Request #{bookingSuccess.bookingId} is now HELD (PENDING OWNER APPROVAL).
              </strong>
              <p className="mono-metric" style={{ marginBlockStart: '0.5rem' }}>
                {bookingSuccess.courtCode} · {formatPhp(bookingSuccess.totalPhp)}
              </p>
            </div>

            <div className="payment-disclaimer">
              <strong>Payment Coming Soon:</strong> Online payment is not yet active. Once the court
              owner approves your booking, arrange payment directly with the venue:
              <p style={{ marginBlockStart: '0.5rem' }}>{venue.paymentInstructions}</p>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
              <Link
                to="/bookings"
                className="brutal-btn brutal-btn--primary"
                onClick={() => setDialogOpen(false)}
              >
                View My Bookings
              </Link>
              <button
                type="button"
                className="brutal-btn"
                onClick={() => {
                  setDialogOpen(false);
                  setBookingSuccess(null);
                }}
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form className="form-stack" onSubmit={(e) => void handleConfirmBooking(e)}>
            {bookingError && (
              <div className="form-alert form-alert--error" role="alert">
                {bookingError}
              </div>
            )}

            <div className="brutal-card" style={{ boxShadow: 'none' }}>
              <p className="mono-metric">
                <strong>{venue.name}</strong> — {selectedCourt?.code} ({selectedCourt?.name})
              </p>
              <p className="mono-metric">
                DATE: {formatManilaDateLabel(selectedDate)} ({selectedDate})
              </p>
              <p className="mono-metric">
                SLOTS: {selectedSlots.map((s) => formatManilaTime(s)).join(', ')}
              </p>
              <p
                className="mono-metric"
                style={{ fontSize: 'var(--text-mono-lg)', fontWeight: 700 }}
              >
                ESTIMATED TOTAL: {formatPhp(estimatedTotal)}
              </p>
            </div>

            <div className="payment-disclaimer">
              <strong>Online Payment Coming Soon:</strong> Submitting this request places a 12-hour
              hold on the selected slot(s) while the court owner reviews (and automatically cancels
              if the booking start time passes without approval). Payment is arranged directly with
              the venue.
            </div>

            <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
              <label htmlFor="booking-note" className="field-label">
                Optional Note for Court Owner
              </label>
              <textarea
                id="booking-note"
                className="brutal-input"
                rows={3}
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. 4 players, need 2 rental paddles"
              />
            </div>

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '0.75rem',
                justifyContent: 'flex-end',
              }}
            >
              <button type="button" className="brutal-btn" onClick={() => setDialogOpen(false)}>
                Cancel
              </button>
              <button
                type="submit"
                className="brutal-btn brutal-btn--primary"
                disabled={submitting}
              >
                {submitting ? 'Submitting Hold…' : 'Lock In Request'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </>
  );
}

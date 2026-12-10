import { calculateUtilizationPercent, formatPhp, formatSurfaceType } from '@shared/domain/metrics';
import {
  formatCountdownUntil,
  formatManilaDateLabel,
  formatManilaDateTime,
  formatManilaTime,
  getBookableDatesManila,
  getTodayManilaDate,
} from '@shared/domain/slots';
import type {
  AffectedBookingSummary,
  CourtItem,
  CourtSurfaceType,
  DenialReasonCode,
  OwnerBookingItem,
  OwnerDashboardResponse,
  OwnerScheduleCourt,
  OwnerVenueItem,
} from '@shared/types/api';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { Link } from 'react-router-dom';
import { Temporal } from 'temporal-polyfill';
import { BookingsBarChart, UtilizationRing } from '@/components/ui/DashboardCharts';
import { DbWakingNotice } from '@/components/ui/DbWakingNotice';
import { ModalDialog } from '@/components/ui/ModalDialog';
import { useAuth } from '@/features/auth/AuthContext';
import { ApiError, apiFetch } from '@/lib/api-client';
import { compressReceiptImage } from '@/lib/image-compress';

interface OwnerDashboardViewProps {
  readOnly?: boolean;
  title?: string;
  subtitle?: string;
  initialDashboard?: OwnerDashboardResponse;
  initialSchedule?: OwnerScheduleCourt[];
  initialBookings?: OwnerBookingItem[];
}

function bookingStatusBadgeClass(status: OwnerBookingItem['status']): string {
  switch (status) {
    case 'APPROVED':
    case 'COMPLETED':
      return 'brutal-badge brutal-badge--primary';
    case 'PENDING':
      return 'brutal-badge brutal-badge--secondary';
    case 'DENIED':
    case 'CANCELLED':
    case 'EXPIRED':
    case 'NO_SHOW':
      return 'brutal-badge brutal-badge--tertiary';
    default:
      return 'brutal-badge brutal-badge--muted';
  }
}

export function OwnerDashboardView({
  readOnly = false,
  title = 'COURT OWNER PORTAL',
  subtitle = 'Manage bookings, walk-ins, court availability, and daily schedule.',
  initialDashboard,
  initialSchedule,
  initialBookings,
}: OwnerDashboardViewProps) {
  const bookingsSectionRef = useRef<HTMLElement | null>(null);
  const bookableDates = useMemo(() => getBookableDatesManila(), []);

  const [dashboard, setDashboard] = useState<OwnerDashboardResponse | null>(
    initialDashboard ?? null,
  );
  const [bookings, setBookings] = useState<OwnerBookingItem[]>(initialBookings ?? []);
  const [schedule, setSchedule] = useState<OwnerScheduleCourt[]>(initialSchedule ?? []);
  const [scheduleDate, setScheduleDate] = useState<string>(() => getTodayManilaDate());
  const [statusFilter, setStatusFilter] = useState<'NEEDS_ACTION' | 'PENDING' | 'APPROVED' | 'ALL'>(
    'NEEDS_ACTION',
  );
  const [bookingsPage, setBookingsPage] = useState(1);
  const BOOKINGS_PER_PAGE = 10;

  const [loading, setLoading] = useState(!initialDashboard);
  const [wakingDb, setWakingDb] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<number | null>(null);

  // Deny dialog state
  const [denyTarget, setDenyTarget] = useState<OwnerBookingItem | null>(null);
  const [denyReason, setDenyReason] = useState<DenialReasonCode>('EMERGENCY_MAINTENANCE');
  const [denyNote, setDenyNote] = useState('');

  // Payment proof viewer dialog state
  const [proofTarget, setProofTarget] = useState<OwnerBookingItem | null>(null);

  // Refund proof dialog state (when approving cancellation on a paid/submitted booking)
  const [refundTarget, setRefundTarget] = useState<OwnerBookingItem | null>(null);
  const [refundRefLast5, setRefundRefLast5] = useState('');
  const [refundDataUrl, setRefundDataUrl] = useState<string | null>(null);
  const [refundKb, setRefundKb] = useState<number | null>(null);
  const [refundCompressing, setRefundCompressing] = useState(false);
  const [refundError, setRefundError] = useState<string | null>(null);

  // Venue settings (create or edit) dialog state
  const [venueModalMode, setVenueModalMode] = useState<'CREATE' | 'EDIT' | null>(null);
  const [editingVenueId, setEditingVenueId] = useState<number | null>(null);
  const [venueName, setVenueName] = useState('');
  const [venueAddress, setVenueAddress] = useState('');
  const [venueOpenHour, setVenueOpenHour] = useState('6');
  const [venueCloseHour, setVenueCloseHour] = useState('22');
  const [venuePayInst, setVenuePayInst] = useState('');
  const [venueModalError, setVenueModalError] = useState<string | null>(null);
  const [venueModalSubmitting, setVenueModalSubmitting] = useState(false);

  // Court settings (create or edit) dialog state
  const [courtModalMode, setCourtModalMode] = useState<'CREATE' | 'EDIT' | null>(null);
  const [courtModalVenueId, setCourtModalVenueId] = useState<number | null>(null);
  const [editingCourtId, setEditingCourtId] = useState<number | null>(null);
  const [courtCode, setCourtCode] = useState('');
  const [courtName, setCourtName] = useState('');
  const [courtSurface, setCourtSurface] = useState<CourtSurfaceType>('INDOOR_AC');
  const [courtRate, setCourtRate] = useState('250');
  const [courtModalError, setCourtModalError] = useState<string | null>(null);
  const [courtModalSubmitting, setCourtModalSubmitting] = useState(false);

  // Walk-in dialog state
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [walkInCourtId, setWalkInCourtId] = useState('');
  const [walkInDate, setWalkInDate] = useState(() => getTodayManilaDate());
  const [walkInStartHour, setWalkInStartHour] = useState('17');
  const [walkInHours, setWalkInHours] = useState('1');
  const [walkInName, setWalkInName] = useState('');
  const [walkInPhone, setWalkInPhone] = useState('');
  const [walkInError, setWalkInError] = useState<string | null>(null);
  const [walkInSubmitting, setWalkInSubmitting] = useState(false);

  // Manage court availability dialog state
  const [availOpen, setAvailOpen] = useState(false);
  const [availCourtId, setAvailCourtId] = useState('');
  const [availStatus, setAvailStatus] = useState<'ACTIVE' | 'LOCKED' | 'MAINTENANCE'>(
    'MAINTENANCE',
  );
  const [availReason, setAvailReason] = useState('');
  const [availUseRange, setAvailUseRange] = useState(false);
  const [availDate, setAvailDate] = useState(() => getTodayManilaDate());
  const [availStartHour, setAvailStartHour] = useState('08');
  const [availEndHour, setAvailEndHour] = useState('12');
  const [affectedBookings, setAffectedBookings] = useState<AffectedBookingSummary[]>([]);
  const [availError, setAvailError] = useState<string | null>(null);
  const [availSubmitting, setAvailSubmitting] = useState(false);

  const allCourts = useMemo(() => {
    if (!dashboard) {
      return [];
    }
    return dashboard.venues.flatMap((v) =>
      v.courts.map((c) => ({ ...c, venueName: v.name, venueId: v.id })),
    );
  }, [dashboard]);

  const loadAll = useCallback(async () => {
    if (readOnly) {
      return;
    }
    setError(null);
    try {
      const [dashData, bookingsData, schedData] = await Promise.all([
        apiFetch<OwnerDashboardResponse>('/api/owner/dashboard', {
          onWakingDb: () => setWakingDb(true),
        }),
        apiFetch<{ items: OwnerBookingItem[] }>(
          `/api/owner/bookings?status=${encodeURIComponent(statusFilter)}`,
          { onWakingDb: () => setWakingDb(true) },
        ),
        apiFetch<{ items: OwnerScheduleCourt[] }>(
          `/api/owner/schedule?date=${encodeURIComponent(scheduleDate)}`,
          { onWakingDb: () => setWakingDb(true) },
        ),
      ]);
      setDashboard(dashData);
      setBookings(bookingsData.items ?? []);
      setSchedule(schedData.items ?? []);

      const firstCourtId = dashData.venues[0]?.courts[0]?.id;
      if (firstCourtId) {
        setWalkInCourtId((prev) => prev || String(firstCourtId));
        setAvailCourtId((prev) => prev || String(firstCourtId));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load owner portal.');
    } finally {
      setWakingDb(false);
      setLoading(false);
    }
  }, [readOnly, statusFilter, scheduleDate]);

  useEffect(() => {
    if (!readOnly) {
      void loadAll();
    }
  }, [readOnly, loadAll]);

  const handleApprove = async (bookingId: number) => {
    setActionBusyId(bookingId);
    setError(null);
    try {
      await apiFetch(`/api/owner/bookings/${bookingId}/approve`, { method: 'POST' });
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not approve booking.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleRequestPayment = async (bookingId: number) => {
    setActionBusyId(bookingId);
    setError(null);
    try {
      await apiFetch(`/api/owner/bookings/${bookingId}/request-payment`, { method: 'POST' });
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not request payment.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleVerifyPayment = async (bookingId: number) => {
    setActionBusyId(bookingId);
    setError(null);
    try {
      await apiFetch(`/api/owner/bookings/${bookingId}/verify-payment`, { method: 'POST' });
      setProofTarget(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not verify payment.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleCancelDecision = async (
    bookingId: number,
    decision: 'APPROVE' | 'DECLINE',
    refund?: { refundRefLast5?: string; refundProofImage?: string },
  ) => {
    setActionBusyId(bookingId);
    setError(null);
    try {
      await apiFetch(`/api/owner/bookings/${bookingId}/cancel-decision`, {
        method: 'POST',
        body: {
          decision,
          refundRefLast5: refund?.refundRefLast5 || undefined,
          refundProofImage: refund?.refundProofImage || undefined,
        },
      });
      setRefundTarget(null);
      setRefundRefLast5('');
      setRefundDataUrl(null);
      setRefundKb(null);
      await loadAll();
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : 'Could not process cancellation decision.';
      if (refundTarget) {
        setRefundError(msg);
      } else {
        setError(msg);
      }
    } finally {
      setActionBusyId(null);
    }
  };

  const handleMarkBookingStatus = async (bookingId: number, status: 'COMPLETED' | 'NO_SHOW') => {
    setActionBusyId(bookingId);
    setError(null);
    try {
      await apiFetch(`/api/owner/bookings/${bookingId}/status`, {
        method: 'POST',
        body: { status },
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update booking status.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleRefundFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      setRefundDataUrl(null);
      setRefundKb(null);
      return;
    }
    setRefundError(null);
    setRefundCompressing(true);
    try {
      const compressed = await compressReceiptImage(file);
      setRefundDataUrl(compressed.dataUrl);
      setRefundKb(Math.max(1, Math.round(compressed.approxBytes / 1024)));
    } catch (err) {
      setRefundError(err instanceof Error ? err.message : 'Could not compress refund screenshot.');
      setRefundDataUrl(null);
      setRefundKb(null);
    } finally {
      setRefundCompressing(false);
    }
  };

  const handleRefundApproveSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!refundTarget) {
      return;
    }
    const cleanRef = refundRefLast5.trim();
    if (!cleanRef && !refundDataUrl) {
      setRefundError('Provide the last 5 characters of the refund reference # or a screenshot.');
      return;
    }
    setRefundError(null);
    await handleCancelDecision(refundTarget.id, 'APPROVE', {
      refundRefLast5: cleanRef || undefined,
      refundProofImage: refundDataUrl || undefined,
    });
  };

  const openCreateVenueModal = () => {
    setVenueModalMode('CREATE');
    setEditingVenueId(null);
    setVenueName('');
    setVenueAddress('');
    setVenueOpenHour('6');
    setVenueCloseHour('22');
    setVenuePayInst('GCash / Maya / Cash at reception. Send proof after booking.');
    setVenueModalError(null);
  };

  const openEditVenueModal = (v: OwnerVenueItem) => {
    setVenueModalMode('EDIT');
    setEditingVenueId(v.id);
    setVenueName(v.name);
    setVenueAddress(v.address);
    setVenueOpenHour(String(v.openHour));
    setVenueCloseHour(String(v.closeHour));
    setVenuePayInst(v.paymentInstructions);
    setVenueModalError(null);
  };

  const handleVenueModalSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setVenueModalError(null);
    setVenueModalSubmitting(true);
    try {
      const payload = {
        name: venueName.trim(),
        address: venueAddress.trim(),
        openHour: Number(venueOpenHour),
        closeHour: Number(venueCloseHour),
        paymentInstructions: venuePayInst.trim(),
      };
      if (venueModalMode === 'CREATE') {
        await apiFetch('/api/owner/venues', { method: 'POST', body: payload });
      } else if (venueModalMode === 'EDIT' && editingVenueId) {
        await apiFetch(`/api/owner/venues/${editingVenueId}`, { method: 'PUT', body: payload });
      }
      setVenueModalMode(null);
      await loadAll();
    } catch (err) {
      setVenueModalError(err instanceof ApiError ? err.message : 'Could not save venue settings.');
    } finally {
      setVenueModalSubmitting(false);
    }
  };

  const openCreateCourtModal = (venue: OwnerVenueItem) => {
    setCourtModalMode('CREATE');
    setCourtModalVenueId(venue.id);
    setEditingCourtId(null);
    const nextNum = venue.courts.length + 1;
    setCourtCode(`CT-${String(nextNum).padStart(2, '0')}`);
    setCourtName(`Court ${String(nextNum).padStart(2, '0')}`);
    setCourtSurface('INDOOR_AC');
    setCourtRate('250');
    setCourtModalError(null);
  };

  const openEditCourtModal = (venueId: number, court: CourtItem) => {
    setCourtModalMode('EDIT');
    setCourtModalVenueId(venueId);
    setEditingCourtId(court.id);
    setCourtCode(court.code);
    setCourtName(court.name);
    setCourtSurface(court.surfaceType);
    setCourtRate(String(court.hourlyRatePhp));
    setCourtModalError(null);
  };

  const handleCourtModalSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setCourtModalError(null);
    setCourtModalSubmitting(true);
    try {
      if (courtModalMode === 'CREATE' && courtModalVenueId) {
        await apiFetch(`/api/owner/venues/${courtModalVenueId}/courts`, {
          method: 'POST',
          body: {
            code: courtCode.trim().toUpperCase(),
            name: courtName.trim(),
            surfaceType: courtSurface,
            hourlyRatePhp: Number(courtRate),
          },
        });
      } else if (courtModalMode === 'EDIT' && editingCourtId) {
        await apiFetch(`/api/owner/courts/${editingCourtId}`, {
          method: 'PUT',
          body: {
            name: courtName.trim(),
            surfaceType: courtSurface,
            hourlyRatePhp: Number(courtRate),
          },
        });
      }
      setCourtModalMode(null);
      await loadAll();
    } catch (err) {
      setCourtModalError(err instanceof ApiError ? err.message : 'Could not save court.');
    } finally {
      setCourtModalSubmitting(false);
    }
  };

  const handleDenySubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!denyTarget) {
      return;
    }
    setActionBusyId(denyTarget.id);
    setError(null);
    try {
      await apiFetch(`/api/owner/bookings/${denyTarget.id}/deny`, {
        method: 'POST',
        body: {
          denialReasonCode: denyReason,
          note: denyNote.trim() || undefined,
        },
      });
      setDenyTarget(null);
      setDenyNote('');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not deny booking.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleWalkInSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setWalkInError(null);
    setWalkInSubmitting(true);
    try {
      const startH = Number(walkInStartHour);
      const countH = Number(walkInHours);
      const plainDate = Temporal.PlainDate.from(walkInDate);
      const slotStartsUtc: string[] = [];
      for (let i = 0; i < countH; i += 1) {
        const zdt = plainDate.toZonedDateTime({
          timeZone: 'Asia/Manila',
          plainTime: Temporal.PlainTime.from({ hour: startH + i, minute: 0, second: 0 }),
        });
        slotStartsUtc.push(zdt.toInstant().toString());
      }

      await apiFetch('/api/owner/walk-ins', {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: {
          courtId: Number(walkInCourtId),
          slotStartsUtc,
          walkinName: walkInName.trim(),
          walkinPhone: walkInPhone.trim(),
        },
      });

      setWalkInOpen(false);
      setWalkInName('');
      setWalkInPhone('');
      await loadAll();
    } catch (err) {
      setWalkInError(err instanceof ApiError ? err.message : 'Could not create walk-in booking.');
    } finally {
      setWalkInSubmitting(false);
    }
  };

  const submitAvailability = async (cancelAffected: boolean) => {
    setAvailError(null);
    setAvailSubmitting(true);
    try {
      let blockStartUtc: string | undefined;
      let blockEndUtc: string | undefined;

      if (availUseRange && availStatus !== 'ACTIVE') {
        const plainDate = Temporal.PlainDate.from(availDate);
        blockStartUtc = plainDate
          .toZonedDateTime({
            timeZone: 'Asia/Manila',
            plainTime: Temporal.PlainTime.from({ hour: Number(availStartHour), minute: 0 }),
          })
          .toInstant()
          .toString();
        blockEndUtc = plainDate
          .toZonedDateTime({
            timeZone: 'Asia/Manila',
            plainTime: Temporal.PlainTime.from({ hour: Number(availEndHour), minute: 0 }),
          })
          .toInstant()
          .toString();
      }

      const res = await fetch(`/api/owner/courts/${availCourtId}/availability`, {
        method: 'PUT',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'fetch',
        },
        body: JSON.stringify({
          status: availStatus,
          blockStartUtc,
          blockEndUtc,
          reason: availReason.trim() || undefined,
          cancelAffected,
        }),
      });

      const body = (await res.json()) as {
        error?: { code?: string; message?: string };
        affectedBookings?: AffectedBookingSummary[];
      };

      if (res.status === 409 && body.error?.code === 'AFFECTED_BOOKINGS') {
        setAffectedBookings(body.affectedBookings ?? []);
        setAvailError(body.error.message ?? 'Overlapping approved bookings found.');
        return;
      }

      if (!res.ok) {
        setAvailError(body.error?.message ?? 'Could not update court availability.');
        return;
      }

      setAvailOpen(false);
      setAffectedBookings([]);
      setAvailReason('');
      await loadAll();
    } catch {
      setAvailError('Network error while updating court availability.');
    } finally {
      setAvailSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="brutal-card" role="status">
        <span className="mono-metric">LOADING OWNER PORTAL…</span>
      </div>
    );
  }

  if (!dashboard) {
    return (
      <section className="brutal-card" role="alert">
        <h1>Could Not Load Owner Portal</h1>
        <p>{error ?? 'An unexpected error occurred while loading your court owner data.'}</p>
        <div>
          <button
            type="button"
            className="brutal-btn brutal-btn--primary"
            onClick={() => {
              setLoading(true);
              void loadAll();
            }}
          >
            Retry
          </button>
        </div>
      </section>
    );
  }

  const utilizationPct = calculateUtilizationPercent(
    dashboard.todayBookedHours,
    dashboard.todayAvailableHours,
  );
  const total14d = dashboard.dailyBookings.reduce((sum, pt) => sum + Number(pt.count ?? 0), 0);
  const totalBookingPages = Math.max(1, Math.ceil(bookings.length / BOOKINGS_PER_PAGE));
  const safeBookingsPage = Math.min(bookingsPage, totalBookingPages);
  const paginatedBookings = bookings.slice(
    (safeBookingsPage - 1) * BOOKINGS_PER_PAGE,
    safeBookingsPage * BOOKINGS_PER_PAGE,
  );

  return (
    <>
      <div className="brutal-card-header">
        <div>
          <h1 className="page-title-lg">{title}</h1>
          <p className="page-subtitle">{subtitle}</p>
        </div>

        {!readOnly && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
            <button
              type="button"
              className="brutal-btn brutal-btn--primary"
              onClick={() => {
                setWalkInError(null);
                setWalkInOpen(true);
              }}
            >
              + Add Walk-In
            </button>
            <button
              type="button"
              className="brutal-btn"
              onClick={() => {
                setAvailError(null);
                setAffectedBookings([]);
                setAvailOpen(true);
              }}
            >
              Manage Availability
            </button>
            <button type="button" className="brutal-btn" onClick={openCreateVenueModal}>
              + Add Venue
            </button>
          </div>
        )}
      </div>

      <DbWakingNotice visible={wakingDb} />

      {error && (
        <div className="form-alert form-alert--error" role="alert">
          {error}
        </div>
      )}

      {/* 4 Bento Cards */}
      <section className="bento-grid" aria-label="Owner key metrics">
        {/* Bento 1: 14-day Bookings Graph */}
        <article className="bento-card">
          <div className="brutal-card-header">
            <h2 style={{ fontSize: 'var(--text-headline-sm)' }}>Bookings (14 Days)</h2>
            <span className="mono-metric" style={{ fontWeight: 700 }}>
              {total14d}
            </span>
          </div>
          <BookingsBarChart
            data={dashboard.dailyBookings}
            caption="Bookings per day (last 14 days)"
          />
          {!readOnly && (
            <button
              type="button"
              className="brutal-btn"
              onClick={() => bookingsSectionRef.current?.scrollIntoView({ behavior: 'smooth' })}
            >
              View Bookings
            </button>
          )}
        </article>

        {/* Bento 2: Today's Booked Revenue + Booked Court-Hours */}
        <article className="bento-card">
          <div className="brutal-card-header">
            <h2 style={{ fontSize: 'var(--text-headline-sm)' }}>Today&apos;s Booked Revenue</h2>
            <span className="brutal-badge brutal-badge--muted">NOT COLLECTED</span>
          </div>
          <div>
            <div className="bento-kpi mono-metric">
              {formatPhp(dashboard.todayBookedRevenuePhp)}
            </div>
            <p className="field-hint" style={{ marginBlockStart: '0.5rem' }}>
              Booked revenue in PHP (online payments coming soon).
            </p>
          </div>
          <p className="mono-metric" style={{ fontWeight: 700 }}>
            BOOKED COURT-HOURS TODAY: {dashboard.todayBookedHours} HRS
          </p>
        </article>

        {/* Bento 3: Court Utilization */}
        <article className="bento-card">
          <div className="brutal-card-header">
            <h2 style={{ fontSize: 'var(--text-headline-sm)' }}>Court Utilization</h2>
            <span className="brutal-badge brutal-badge--secondary">TODAY</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <UtilizationRing percent={utilizationPct} label="Today's court utilization" />
            <div className="mono-metric">
              <div>
                <strong>{dashboard.todayBookedHours}</strong> booked hrs
              </div>
              <div style={{ color: 'var(--color-on-surface-muted)' }}>
                of <strong>{dashboard.todayAvailableHours}</strong> available hrs
              </div>
            </div>
          </div>
        </article>

        {/* Bento 4: Next Check-In */}
        <article className="bento-card">
          <div className="brutal-card-header">
            <h2 style={{ fontSize: 'var(--text-headline-sm)' }}>Next Check-In</h2>
            <span className="brutal-badge brutal-badge--primary">UPCOMING</span>
          </div>
          {dashboard.nextCheckIn ? (
            <div style={{ display: 'grid', gap: '0.35rem' }}>
              <div
                className="mono-metric"
                style={{ fontSize: 'var(--text-mono-lg)', fontWeight: 700 }}
              >
                {dashboard.nextCheckIn.courtCode} ·{' '}
                {formatManilaTime(dashboard.nextCheckIn.slotStartUtc)}
              </div>
              <p>
                <strong>{dashboard.nextCheckIn.playerName}</strong> (
                {dashboard.nextCheckIn.venueName})
              </p>
              <span className="brutal-badge brutal-badge--secondary" style={{ alignSelf: 'start' }}>
                {formatCountdownUntil(dashboard.nextCheckIn.slotStartUtc)}
              </span>
            </div>
          ) : (
            <p className="field-hint">No upcoming approved check-ins scheduled yet.</p>
          )}
        </article>
      </section>

      {/* Today's Court Schedule */}
      <section aria-labelledby="schedule-heading" style={{ display: 'grid', gap: '1rem' }}>
        <div className="brutal-card-header">
          <h2 id="schedule-heading">TODAY&apos;S COURT SCHEDULE</h2>
          {!readOnly && (
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
              <span className="field-label">Date:</span>
              <select
                className="brutal-input mono-metric"
                style={{ inlineSize: 'auto' }}
                value={scheduleDate}
                onChange={(e) => setScheduleDate(e.target.value)}
              >
                {bookableDates.slice(0, 14).map((d) => (
                  <option key={d} value={d}>
                    {formatManilaDateLabel(d)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <div className="card-grid">
          {schedule.map((court) => (
            <article key={court.courtId} className="brutal-card">
              <div className="brutal-card-header">
                <div>
                  <h3>
                    {court.courtCode} — {court.venueName}
                  </h3>
                  <p className="mono-metric" style={{ fontSize: 'var(--text-mono-sm)' }}>
                    {formatPhp(court.hourlyRatePhp)}/HR
                  </p>
                </div>
                <span
                  className={`brutal-badge ${
                    court.courtStatus === 'ACTIVE'
                      ? 'brutal-badge--primary'
                      : 'brutal-badge--tertiary'
                  }`}
                >
                  {court.courtStatus}
                </span>
              </div>

              {court.slots.length === 0 && court.blocks.length === 0 ? (
                <p className="field-hint">All operating hours open on this date.</p>
              ) : (
                <div className="schedule-chips">
                  {court.slots.map((s) => (
                    <span
                      key={`${s.bookingId}-${s.slotStartUtc}`}
                      className={`schedule-chip${s.status === 'PENDING' ? ' schedule-chip--pending' : ''}`}
                    >
                      {formatManilaTime(s.slotStartUtc)} · {s.playerName}{' '}
                      {s.source === 'WALK_IN' ? '(WALK-IN)' : `(${s.status})`}
                    </span>
                  ))}
                  {court.blocks.map((blk) => (
                    <span key={blk.id} className="schedule-chip schedule-chip--block">
                      {blk.blockType}: {formatManilaTime(blk.blockStart)}–
                      {formatManilaTime(blk.blockEnd)}
                      {blk.reason ? ` (${blk.reason})` : ''}
                    </span>
                  ))}
                </div>
              )}
            </article>
          ))}
        </div>
      </section>

      {/* Booking Requests Table */}
      <section
        ref={bookingsSectionRef}
        aria-labelledby="owner-bookings-heading"
        style={{ display: 'grid', gap: '1rem' }}
      >
        <div className="brutal-card-header">
          <h2 id="owner-bookings-heading">BOOKING REQUESTS</h2>
          {!readOnly && (
            <div className="filter-pills" role="group" aria-label="Filter bookings by status">
              {(
                [
                  { id: 'NEEDS_ACTION', label: 'NEEDS ACTION' },
                  { id: 'PENDING', label: 'PENDING' },
                  { id: 'APPROVED', label: 'APPROVED' },
                  { id: 'ALL', label: 'ALL' },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  className="filter-pill"
                  aria-pressed={statusFilter === st.id}
                  onClick={() => {
                    setStatusFilter(st.id);
                    setBookingsPage(1);
                  }}
                >
                  {st.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {bookings.length === 0 ? (
          <div className="brutal-card">
            <p className="field-hint">No bookings in this view.</p>
          </div>
        ) : (
          <>
            <div className="table-wrapper" role="region" aria-labelledby="owner-bookings-heading">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Venue / Court</th>
                    <th scope="col">Player</th>
                    <th scope="col">Slots (PHT)</th>
                    <th scope="col">Total</th>
                    <th scope="col">Status</th>
                    {!readOnly && <th scope="col">Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {paginatedBookings.map((b) => (
                    <tr key={b.id}>
                      <td>
                        <strong>{b.venueName}</strong>
                        <div className="mono-metric" style={{ fontSize: 'var(--text-mono-sm)' }}>
                          {b.courtCode}
                        </div>
                      </td>
                      <td>
                        <div>{b.playerName}</div>
                        <div className="mono-metric" style={{ fontSize: 'var(--text-mono-sm)' }}>
                          {b.playerPhone}
                        </div>
                      </td>
                      <td className="mono-metric slot-cell-compact">
                        {b.slotStartsUtc[0] ? formatManilaDateTime(b.slotStartsUtc[0]) : '—'} (
                        {b.slotStartsUtc.length}h)
                      </td>
                      <td className="mono-metric">{formatPhp(b.totalPhp)}</td>
                      <td>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem' }}>
                          <span className={bookingStatusBadgeClass(b.status)}>{b.status}</span>
                          {b.paymentStatus === 'REQUESTED' && (
                            <span className="brutal-badge brutal-badge--tertiary">PAY REQ</span>
                          )}
                          {b.paymentStatus === 'SUBMITTED' && (
                            <span className="brutal-badge brutal-badge--secondary">PROOF SENT</span>
                          )}
                          {b.paymentStatus === 'PAID_OFFLINE' && (
                            <span className="brutal-badge brutal-badge--primary">PAID</span>
                          )}
                          {b.cancelRequestStatus === 'REQUESTED' && (
                            <span className="brutal-badge brutal-badge--tertiary">CANCEL REQ</span>
                          )}
                        </div>
                        {b.cancelRequestStatus === 'REQUESTED' && b.cancelRequestReason && (
                          <div className="field-hint" style={{ marginBlockStart: '0.2rem' }}>
                            Reason: {b.cancelRequestReason}
                          </div>
                        )}
                      </td>
                      {!readOnly && (
                        <td>
                          <div style={{ display: 'grid', gap: '0.35rem' }}>
                            <div className="action-row-inline">
                              {b.status === 'PENDING' && (
                                <>
                                  <button
                                    type="button"
                                    className="brutal-btn brutal-btn--primary brutal-btn--sm"
                                    disabled={actionBusyId === b.id}
                                    onClick={() => void handleApprove(b.id)}
                                  >
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    className="brutal-btn brutal-btn--danger brutal-btn--sm"
                                    disabled={actionBusyId === b.id}
                                    onClick={() => setDenyTarget(b)}
                                  >
                                    Deny
                                  </button>
                                </>
                              )}
                              {(b.status === 'PENDING' || b.status === 'APPROVED') &&
                                b.paymentStatus === 'UNPAID' && (
                                  <button
                                    type="button"
                                    className="brutal-btn brutal-btn--sm"
                                    disabled={actionBusyId === b.id}
                                    onClick={() => void handleRequestPayment(b.id)}
                                  >
                                    Request Payment
                                  </button>
                                )}
                              {b.paymentStatus === 'SUBMITTED' && (
                                <button
                                  type="button"
                                  className="brutal-btn brutal-btn--secondary brutal-btn--sm"
                                  disabled={actionBusyId === b.id}
                                  onClick={() => setProofTarget(b)}
                                >
                                  View Proof
                                </button>
                              )}
                              {b.status === 'APPROVED' && b.cancelRequestStatus !== 'REQUESTED' && (
                                <>
                                  <button
                                    type="button"
                                    className="brutal-btn brutal-btn--primary brutal-btn--sm"
                                    disabled={actionBusyId === b.id}
                                    onClick={() => void handleMarkBookingStatus(b.id, 'COMPLETED')}
                                  >
                                    Completed
                                  </button>
                                  <button
                                    type="button"
                                    className="brutal-btn brutal-btn--danger brutal-btn--sm"
                                    disabled={actionBusyId === b.id}
                                    onClick={() => void handleMarkBookingStatus(b.id, 'NO_SHOW')}
                                  >
                                    No-Show
                                  </button>
                                </>
                              )}
                            </div>

                            {b.cancelRequestStatus === 'REQUESTED' && (
                              <div className="action-row-inline">
                                <button
                                  type="button"
                                  className="brutal-btn brutal-btn--danger brutal-btn--sm"
                                  disabled={actionBusyId === b.id}
                                  onClick={() => {
                                    if (
                                      b.paymentStatus === 'PAID_OFFLINE' ||
                                      b.paymentStatus === 'SUBMITTED'
                                    ) {
                                      setRefundTarget(b);
                                      setRefundRefLast5('');
                                      setRefundDataUrl(null);
                                      setRefundKb(null);
                                      setRefundError(null);
                                    } else {
                                      void handleCancelDecision(b.id, 'APPROVE');
                                    }
                                  }}
                                >
                                  Approve Cancel
                                </button>
                                <button
                                  type="button"
                                  className="brutal-btn brutal-btn--sm"
                                  disabled={actionBusyId === b.id}
                                  onClick={() => void handleCancelDecision(b.id, 'DECLINE')}
                                >
                                  Decline Cancel
                                </button>
                              </div>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {totalBookingPages > 1 && (
              <nav className="pagination-bar" aria-label="Booking requests pagination">
                <button
                  type="button"
                  className="brutal-btn brutal-btn--sm"
                  disabled={safeBookingsPage <= 1}
                  onClick={() => setBookingsPage((p) => Math.max(1, p - 1))}
                >
                  &larr; Previous
                </button>
                <span className="mono-metric" style={{ fontSize: 'var(--text-mono-sm)' }}>
                  PAGE {safeBookingsPage} OF {totalBookingPages} ({bookings.length} BOOKINGS)
                </span>
                <button
                  type="button"
                  className="brutal-btn brutal-btn--sm"
                  disabled={safeBookingsPage >= totalBookingPages}
                  onClick={() => setBookingsPage((p) => Math.min(totalBookingPages, p + 1))}
                >
                  Next &rarr;
                </button>
              </nav>
            )}
          </>
        )}
      </section>

      {/* Owner Venue & Court Settings */}
      {!readOnly && (
        <section
          className="deferred-section"
          aria-labelledby="owner-venues-settings-heading"
          style={{ display: 'grid', gap: '1rem' }}
        >
          <div className="brutal-card-header">
            <h2 id="owner-venues-settings-heading">VENUE &amp; COURT SETTINGS</h2>
            <button
              type="button"
              className="brutal-btn brutal-btn--primary brutal-btn--sm"
              onClick={openCreateVenueModal}
            >
              + Add Another Venue
            </button>
          </div>

          <div className="card-grid">
            {dashboard.venues.map((v) => (
              <article key={v.id} className="brutal-card">
                <div className="brutal-card-header">
                  <div>
                    <h3>{v.name}</h3>
                    <p className="field-hint">{v.address}</p>
                  </div>
                  <span
                    className={`brutal-badge ${
                      v.status === 'ACTIVE'
                        ? 'brutal-badge--primary'
                        : v.status === 'PENDING'
                          ? 'brutal-badge--secondary'
                          : 'brutal-badge--tertiary'
                    }`}
                  >
                    {v.status}
                  </span>
                </div>

                <div className="mono-metric" style={{ fontSize: 'var(--text-mono-sm)' }}>
                  HOURS: {String(v.openHour).padStart(2, '0')}:00 –{' '}
                  {String(v.closeHour).padStart(2, '0')}:00 PHT
                </div>
                <p className="field-hint">
                  <strong>Payment Instructions:</strong> {v.paymentInstructions}
                </p>

                <div style={{ display: 'grid', gap: '0.4rem' }}>
                  {v.courts.map((c) => (
                    <div
                      key={c.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '0.5rem',
                        padding: '0.4rem 0.6rem',
                        border: '1px solid var(--color-outline-subtle)',
                        borderRadius: 'var(--radius-sm)',
                      }}
                    >
                      <div className="mono-metric" style={{ fontSize: 'var(--text-mono-sm)' }}>
                        <strong>{c.code}</strong> · {c.name} ({formatSurfaceType(c.surfaceType)}) ·{' '}
                        {formatPhp(c.hourlyRatePhp)}/HR
                      </div>
                      <button
                        type="button"
                        className="brutal-btn brutal-btn--sm"
                        onClick={() => openEditCourtModal(v.id, c)}
                      >
                        Edit
                      </button>
                    </div>
                  ))}
                </div>

                <div className="action-row-inline" style={{ marginBlockStart: 'auto' }}>
                  <button
                    type="button"
                    className="brutal-btn brutal-btn--sm"
                    onClick={() => openEditVenueModal(v)}
                  >
                    Edit Venue Settings
                  </button>
                  <button
                    type="button"
                    className="brutal-btn brutal-btn--primary brutal-btn--sm"
                    onClick={() => openCreateCourtModal(v)}
                  >
                    + Add Court
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Deny Booking Dialog */}
      {!readOnly && (
        <ModalDialog
          open={Boolean(denyTarget)}
          title={denyTarget ? `Deny Booking #${denyTarget.id}` : 'Deny Booking'}
          onClose={() => setDenyTarget(null)}
        >
          <form className="form-stack" onSubmit={(e) => void handleDenySubmit(e)}>
            <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
              <label htmlFor="deny-reason" className="field-label">
                Denial Reason Code *
              </label>
              <select
                id="deny-reason"
                className="brutal-input"
                value={denyReason}
                onChange={(e) => setDenyReason(e.target.value as DenialReasonCode)}
              >
                <option value="EMERGENCY_MAINTENANCE">Emergency Maintenance</option>
                <option value="FRAUD_SUSPECTED">Fraud Suspected</option>
                <option value="OTHER">Other</option>
              </select>
            </div>

            <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
              <label htmlFor="deny-note" className="field-label">
                Explanation for Player
              </label>
              <textarea
                id="deny-note"
                className="brutal-input"
                rows={3}
                value={denyNote}
                onChange={(e) => setDenyNote(e.target.value)}
                placeholder="Explain briefly why this booking was denied"
              />
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
              <button type="button" className="brutal-btn" onClick={() => setDenyTarget(null)}>
                Cancel
              </button>
              <button type="submit" className="brutal-btn brutal-btn--danger">
                Confirm Denial
              </button>
            </div>
          </form>
        </ModalDialog>
      )}

      {/* Refund Proof Dialog (for approving cancellation of paid bookings) */}
      {!readOnly && (
        <ModalDialog
          open={Boolean(refundTarget)}
          title={refundTarget ? `Refund Proof — ${refundTarget.playerName}` : 'Refund Proof'}
          onClose={() => setRefundTarget(null)}
        >
          <form className="form-stack" onSubmit={(e) => void handleRefundApproveSubmit(e)}>
            {refundError && (
              <div className="form-alert form-alert--error" role="alert">
                {refundError}
              </div>
            )}

            {refundTarget && (
              <p className="field-hint">
                Approving cancellation for <strong>{refundTarget.venueName}</strong> (
                {refundTarget.courtCode}) · Refund amount:{' '}
                <strong>{formatPhp(refundTarget.totalPhp)}</strong>. Provide the last 5 characters
                of the refund reference # and/or a receipt screenshot.
              </p>
            )}

            <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
              <label htmlFor="refund-ref-last5" className="field-label">
                Refund Reference # (Last 5 Characters)
              </label>
              <input
                id="refund-ref-last5"
                type="text"
                className="brutal-input mono-metric"
                maxLength={5}
                placeholder="e.g. 91827"
                value={refundRefLast5}
                onChange={(e) =>
                  setRefundRefLast5(e.target.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 5))
                }
              />
            </div>

            <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
              <label htmlFor="refund-receipt-file" className="field-label">
                Refund Receipt Screenshot (Auto-Compressed)
              </label>
              <input
                id="refund-receipt-file"
                type="file"
                accept="image/*"
                className="brutal-input"
                onChange={(e) => void handleRefundFileChange(e)}
              />
            </div>

            {refundCompressing && (
              <p className="mono-metric" role="status">
                COMPRESSING REFUND SCREENSHOT…
              </p>
            )}

            {refundDataUrl && (
              <div>
                <p
                  className="mono-metric"
                  style={{ fontSize: 'var(--text-mono-sm)', marginBlockEnd: '0.35rem' }}
                >
                  COMPRESSED PREVIEW ({refundKb} KB JPEG)
                </p>
                <img
                  src={refundDataUrl}
                  alt="Compressed refund receipt preview"
                  className="receipt-preview-img"
                />
              </div>
            )}

            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
              <button type="button" className="brutal-btn" onClick={() => setRefundTarget(null)}>
                Cancel
              </button>
              <button
                type="submit"
                className="brutal-btn brutal-btn--danger"
                disabled={refundCompressing || actionBusyId !== null}
              >
                {actionBusyId !== null ? 'Saving…' : 'Approve Cancel & Send Refund Proof'}
              </button>
            </div>
          </form>
        </ModalDialog>
      )}

      {/* Venue Create / Edit Settings Dialog */}
      {!readOnly && (
        <ModalDialog
          open={Boolean(venueModalMode)}
          title={venueModalMode === 'CREATE' ? 'Add New Venue' : 'Edit Venue Settings'}
          onClose={() => setVenueModalMode(null)}
        >
          <form className="form-stack" onSubmit={(e) => void handleVenueModalSubmit(e)}>
            {venueModalError && (
              <div className="form-alert form-alert--error" role="alert">
                {venueModalError}
              </div>
            )}

            <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
              <label htmlFor="venue-settings-name" className="field-label">
                Venue Name *
              </label>
              <input
                id="venue-settings-name"
                type="text"
                className="brutal-input"
                required
                value={venueName}
                onChange={(e) => setVenueName(e.target.value)}
              />
            </div>

            <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
              <label htmlFor="venue-settings-address" className="field-label">
                Full Street Address *
              </label>
              <input
                id="venue-settings-address"
                type="text"
                className="brutal-input"
                required
                value={venueAddress}
                onChange={(e) => setVenueAddress(e.target.value)}
              />
            </div>

            <div className="form-grid-2">
              <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
                <label htmlFor="venue-open-hour" className="field-label">
                  Open Hour (PHT) *
                </label>
                <select
                  id="venue-open-hour"
                  className="brutal-input mono-metric"
                  value={venueOpenHour}
                  onChange={(e) => setVenueOpenHour(e.target.value)}
                >
                  {Array.from({ length: 24 }, (_, h) => (
                    <option key={h} value={h}>
                      {String(h).padStart(2, '0')}:00
                    </option>
                  ))}
                </select>
              </div>

              <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
                <label htmlFor="venue-close-hour" className="field-label">
                  Close Hour (PHT) *
                </label>
                <select
                  id="venue-close-hour"
                  className="brutal-input mono-metric"
                  value={venueCloseHour}
                  onChange={(e) => setVenueCloseHour(e.target.value)}
                >
                  {Array.from({ length: 24 }, (_, idx) => idx + 1).map((h) => (
                    <option key={h} value={h}>
                      {String(h).padStart(2, '0')}:00
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
              <label htmlFor="venue-pay-inst" className="field-label">
                Payment Instructions (GCash / Maya / Bank / Cash) *
              </label>
              <textarea
                id="venue-pay-inst"
                className="brutal-input"
                rows={3}
                required
                value={venuePayInst}
                onChange={(e) => setVenuePayInst(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
              <button type="button" className="brutal-btn" onClick={() => setVenueModalMode(null)}>
                Cancel
              </button>
              <button
                type="submit"
                className="brutal-btn brutal-btn--primary"
                disabled={venueModalSubmitting}
              >
                {venueModalSubmitting
                  ? 'Saving…'
                  : venueModalMode === 'CREATE'
                    ? 'Submit Venue for Approval'
                    : 'Save Venue Settings'}
              </button>
            </div>
          </form>
        </ModalDialog>
      )}

      {/* Court Create / Edit Dialog */}
      {!readOnly && (
        <ModalDialog
          open={Boolean(courtModalMode)}
          title={courtModalMode === 'CREATE' ? 'Add Court' : `Edit Court ${courtCode}`}
          onClose={() => setCourtModalMode(null)}
        >
          <form className="form-stack" onSubmit={(e) => void handleCourtModalSubmit(e)}>
            {courtModalError && (
              <div className="form-alert form-alert--error" role="alert">
                {courtModalError}
              </div>
            )}

            {courtModalMode === 'CREATE' && (
              <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
                <label htmlFor="court-code" className="field-label">
                  Court Code *
                </label>
                <input
                  id="court-code"
                  type="text"
                  className="brutal-input mono-metric"
                  required
                  placeholder="CT-05"
                  value={courtCode}
                  onChange={(e) => setCourtCode(e.target.value.toUpperCase())}
                />
              </div>
            )}

            <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
              <label htmlFor="court-name" className="field-label">
                Court Display Name *
              </label>
              <input
                id="court-name"
                type="text"
                className="brutal-input"
                required
                value={courtName}
                onChange={(e) => setCourtName(e.target.value)}
              />
            </div>

            <div className="form-grid-2">
              <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
                <label htmlFor="court-surface" className="field-label">
                  Surface Type *
                </label>
                <select
                  id="court-surface"
                  className="brutal-input"
                  value={courtSurface}
                  onChange={(e) => setCourtSurface(e.target.value as CourtSurfaceType)}
                >
                  <option value="INDOOR_AC">Indoor AC</option>
                  <option value="OUTDOOR_COVERED">Outdoor Covered</option>
                  <option value="ROOFTOP_HARDCOURT">Outdoor (Open Air)</option>
                </select>
              </div>

              <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
                <label htmlFor="court-rate" className="field-label">
                  Hourly Rate (PHP) *
                </label>
                <input
                  id="court-rate"
                  type="number"
                  min={50}
                  max={50000}
                  className="brutal-input mono-metric"
                  required
                  value={courtRate}
                  onChange={(e) => setCourtRate(e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
              <button type="button" className="brutal-btn" onClick={() => setCourtModalMode(null)}>
                Cancel
              </button>
              <button
                type="submit"
                className="brutal-btn brutal-btn--primary"
                disabled={courtModalSubmitting}
              >
                {courtModalSubmitting
                  ? 'Saving…'
                  : courtModalMode === 'CREATE'
                    ? 'Add Court'
                    : 'Save Court'}
              </button>
            </div>
          </form>
        </ModalDialog>
      )}

      {/* Payment Proof Review Dialog */}
      {!readOnly && (
        <ModalDialog
          open={Boolean(proofTarget)}
          title={proofTarget ? `Payment Proof — ${proofTarget.playerName}` : 'Payment Proof'}
          onClose={() => setProofTarget(null)}
        >
          {proofTarget && (
            <div className="form-stack">
              <div className="mono-metric" style={{ display: 'grid', gap: '0.25rem' }}>
                <span>
                  COURT: {proofTarget.venueName} ({proofTarget.courtCode})
                </span>
                <span>AMOUNT DUE: {formatPhp(proofTarget.totalPhp)}</span>
                <span>
                  REF # (LAST 5): <strong>{proofTarget.paymentRefLast5 || 'Not provided'}</strong>
                </span>
              </div>

              {proofTarget.paymentProofImage ? (
                <div>
                  <p className="field-label" style={{ marginBlockEnd: '0.35rem' }}>
                    Compressed Receipt Screenshot
                  </p>
                  <img
                    src={proofTarget.paymentProofImage}
                    alt={`Payment receipt from ${proofTarget.playerName}`}
                    className="receipt-preview-img"
                  />
                </div>
              ) : (
                <p className="field-hint">No receipt image attached (reference number only).</p>
              )}

              <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
                <button type="button" className="brutal-btn" onClick={() => setProofTarget(null)}>
                  Close
                </button>
                <button
                  type="button"
                  className="brutal-btn brutal-btn--primary"
                  disabled={actionBusyId === proofTarget.id}
                  onClick={() => void handleVerifyPayment(proofTarget.id)}
                >
                  {actionBusyId === proofTarget.id ? 'Verifying…' : 'Verify & Mark Paid'}
                </button>
              </div>
            </div>
          )}
        </ModalDialog>
      )}

      {/* Add Walk-In Dialog */}
      {!readOnly && (
        <ModalDialog
          open={walkInOpen}
          title="Add Walk-In Booking"
          onClose={() => setWalkInOpen(false)}
        >
          <form className="form-stack" onSubmit={(e) => void handleWalkInSubmit(e)}>
            {walkInError && (
              <div className="form-alert form-alert--error" role="alert">
                {walkInError}
              </div>
            )}

            <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
              <label htmlFor="walkin-court" className="field-label">
                Court *
              </label>
              <select
                id="walkin-court"
                className="brutal-input"
                value={walkInCourtId}
                onChange={(e) => setWalkInCourtId(e.target.value)}
                required
              >
                {allCourts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.venueName} — {c.code} ({formatPhp(c.hourlyRatePhp)}/HR)
                  </option>
                ))}
              </select>
            </div>

            <div className="form-grid-2">
              <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
                <label htmlFor="walkin-date" className="field-label">
                  Date *
                </label>
                <select
                  id="walkin-date"
                  className="brutal-input mono-metric"
                  value={walkInDate}
                  onChange={(e) => setWalkInDate(e.target.value)}
                >
                  {bookableDates.slice(0, 14).map((d) => (
                    <option key={d} value={d}>
                      {formatManilaDateLabel(d)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
                <label htmlFor="walkin-hour" className="field-label">
                  Start Hour (PHT) *
                </label>
                <select
                  id="walkin-hour"
                  className="brutal-input mono-metric"
                  value={walkInStartHour}
                  onChange={(e) => setWalkInStartHour(e.target.value)}
                >
                  {Array.from({ length: 16 }, (_, idx) => idx + 6).map((h) => (
                    <option key={h} value={h}>
                      {String(h).padStart(2, '0')}:00
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-grid-2">
              <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
                <label htmlFor="walkin-hours" className="field-label">
                  Duration *
                </label>
                <select
                  id="walkin-hours"
                  className="brutal-input"
                  value={walkInHours}
                  onChange={(e) => setWalkInHours(e.target.value)}
                >
                  <option value="1">1 Hour</option>
                  <option value="2">2 Hours</option>
                  <option value="3">3 Hours</option>
                </select>
              </div>

              <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
                <label htmlFor="walkin-phone" className="field-label">
                  Player PH Phone *
                </label>
                <input
                  id="walkin-phone"
                  type="tel"
                  className="brutal-input"
                  required
                  placeholder="0917 123 4567"
                  value={walkInPhone}
                  onChange={(e) => setWalkInPhone(e.target.value)}
                />
              </div>
            </div>

            <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
              <label htmlFor="walkin-name" className="field-label">
                Walk-In Player Name *
              </label>
              <input
                id="walkin-name"
                type="text"
                className="brutal-input"
                required
                minLength={2}
                value={walkInName}
                onChange={(e) => setWalkInName(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
              <button type="button" className="brutal-btn" onClick={() => setWalkInOpen(false)}>
                Cancel
              </button>
              <button
                type="submit"
                className="brutal-btn brutal-btn--primary"
                disabled={walkInSubmitting}
              >
                {walkInSubmitting ? 'Booking…' : 'Confirm Walk-In'}
              </button>
            </div>
          </form>
        </ModalDialog>
      )}

      {/* Manage Court Availability Dialog */}
      {!readOnly && (
        <ModalDialog
          open={availOpen}
          title="Manage Court Availability"
          onClose={() => {
            setAvailOpen(false);
            setAffectedBookings([]);
          }}
        >
          <div className="form-stack">
            {availError && (
              <div className="form-alert form-alert--error" role="alert">
                {availError}
              </div>
            )}

            <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
              <label htmlFor="avail-court" className="field-label">
                Court
              </label>
              <select
                id="avail-court"
                className="brutal-input"
                value={availCourtId}
                onChange={(e) => {
                  setAvailCourtId(e.target.value);
                  setAffectedBookings([]);
                }}
              >
                {allCourts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.venueName} — {c.code} ({c.status})
                  </option>
                ))}
              </select>
            </div>

            <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
              <label htmlFor="avail-status" className="field-label">
                New Status
              </label>
              <select
                id="avail-status"
                className="brutal-input"
                value={availStatus}
                onChange={(e) => {
                  setAvailStatus(e.target.value as 'ACTIVE' | 'LOCKED' | 'MAINTENANCE');
                  setAffectedBookings([]);
                }}
              >
                <option value="ACTIVE">ACTIVE (Open for Booking)</option>
                <option value="LOCKED">LOCKED</option>
                <option value="MAINTENANCE">MAINTENANCE</option>
              </select>
            </div>

            {availStatus !== 'ACTIVE' && (
              <>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                  <input
                    type="checkbox"
                    checked={availUseRange}
                    onChange={(e) => setAvailUseRange(e.target.checked)}
                  />
                  <span>
                    Apply only to a specific date &amp; hour range (creates a court block)
                  </span>
                </label>

                {availUseRange && (
                  <div className="form-grid-2">
                    <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
                      <label htmlFor="avail-date" className="field-label">
                        Date
                      </label>
                      <select
                        id="avail-date"
                        className="brutal-input mono-metric"
                        value={availDate}
                        onChange={(e) => setAvailDate(e.target.value)}
                      >
                        {bookableDates.slice(0, 14).map((d) => (
                          <option key={d} value={d}>
                            {formatManilaDateLabel(d)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="form-grid-2">
                      <div
                        className="field"
                        style={{ paddingInlineStart: 0, borderInlineStart: 0 }}
                      >
                        <label htmlFor="avail-start" className="field-label">
                          From
                        </label>
                        <input
                          id="avail-start"
                          type="number"
                          min={6}
                          max={22}
                          className="brutal-input mono-metric"
                          value={availStartHour}
                          onChange={(e) => setAvailStartHour(e.target.value)}
                        />
                      </div>
                      <div
                        className="field"
                        style={{ paddingInlineStart: 0, borderInlineStart: 0 }}
                      >
                        <label htmlFor="avail-end" className="field-label">
                          To
                        </label>
                        <input
                          id="avail-end"
                          type="number"
                          min={7}
                          max={23}
                          className="brutal-input mono-metric"
                          value={availEndHour}
                          onChange={(e) => setAvailEndHour(e.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
                  <label htmlFor="avail-reason" className="field-label">
                    Reason
                  </label>
                  <input
                    id="avail-reason"
                    type="text"
                    className="brutal-input"
                    placeholder="e.g. Floor resurfacing, net replacement"
                    value={availReason}
                    onChange={(e) => setAvailReason(e.target.value)}
                  />
                </div>
              </>
            )}

            {affectedBookings.length > 0 && (
              <div className="form-alert form-alert--error">
                <strong>Affected Approved Bookings ({affectedBookings.length}):</strong>
                <ul>
                  {affectedBookings.map((ab) => (
                    <li key={ab.bookingId} className="mono-metric">
                      #{ab.bookingId} — {ab.playerName} ({formatManilaDateTime(ab.slotStartUtc)})
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '0.75rem',
                justifyContent: 'flex-end',
              }}
            >
              <button type="button" className="brutal-btn" onClick={() => setAvailOpen(false)}>
                Cancel
              </button>
              {affectedBookings.length > 0 ? (
                <button
                  type="button"
                  className="brutal-btn brutal-btn--danger"
                  disabled={availSubmitting}
                  onClick={() => void submitAvailability(true)}
                >
                  Cancel Affected &amp; Apply ({affectedBookings.length})
                </button>
              ) : (
                <button
                  type="button"
                  className="brutal-btn brutal-btn--primary"
                  disabled={availSubmitting}
                  onClick={() => void submitAvailability(false)}
                >
                  {availSubmitting ? 'Saving…' : 'Update Availability'}
                </button>
              )}
            </div>
          </div>
        </ModalDialog>
      )}
    </>
  );
}

export default function OwnerDashboardPage() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="brutal-card" role="status">
        <span className="mono-metric">CHECKING OWNER SESSION…</span>
      </div>
    );
  }

  if (!user || user.role !== 'OWNER') {
    return (
      <section className="brutal-card" role="alert">
        <h1>Court Owner Access Only</h1>
        <p>
          Sign in with an approved Court Owner account (or one of the seeded demo owner emails on
          the Sign-In page) to access the Court Owner Portal.
        </p>
        <div>
          <Link to="/signin" className="brutal-btn brutal-btn--primary">
            Go to Sign In
          </Link>
        </div>
      </section>
    );
  }

  if (user.status === 'PENDING_APPROVAL') {
    return (
      <section className="brutal-card">
        <h1>Awaiting Admin Approval</h1>
        <p>Your court owner registration is pending city admin review.</p>
      </section>
    );
  }

  return <OwnerDashboardView />;
}

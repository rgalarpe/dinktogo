import { calculateUtilizationPercent, formatPhp } from '@shared/domain/metrics';
import { formatManilaDateTime } from '@shared/domain/slots';
import type {
  AdminDashboardResponse,
  AdminOwnerRow,
  AdminUserRow,
  AdminVenueDrilldownResponse,
  AdminVenueRow,
  OwnerBookingItem,
} from '@shared/types/api';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookingsBarChart, UtilizationRing } from '@/components/ui/DashboardCharts';
import { DbWakingNotice } from '@/components/ui/DbWakingNotice';
import { useAuth } from '@/features/auth/AuthContext';
import { OwnerDashboardView } from '@/features/owner/OwnerDashboardPage';
import { ApiError, apiFetch } from '@/lib/api-client';

type VenueSortKey = 'name' | 'ownerName' | 'courtCount' | 'status';
type SortDir = 'ascending' | 'descending';
type AdminSubView = 'OVERVIEW' | 'BOOKINGS' | 'VENUE_DRILLDOWN';

const textCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export default function AdminDashboardPage() {
  const { user, loading: authLoading } = useAuth();

  const [subView, setSubView] = useState<AdminSubView>('OVERVIEW');
  const [dashboard, setDashboard] = useState<AdminDashboardResponse | null>(null);
  const [venues, setVenues] = useState<AdminVenueRow[]>([]);
  const [owners, setOwners] = useState<AdminOwnerRow[]>([]);
  const [accounts, setAccounts] = useState<AdminUserRow[]>([]);
  const [platformBookings, setPlatformBookings] = useState<OwnerBookingItem[]>([]);
  const [drilldown, setDrilldown] = useState<AdminVenueDrilldownResponse | null>(null);

  const [sortKey, setSortKey] = useState<VenueSortKey>('name');
  const [sortDir, setSortDir] = useState<SortDir>('ascending');
  const [sortAnnouncement, setSortAnnouncement] = useState('');

  const [loading, setLoading] = useState(true);
  const [wakingDb, setWakingDb] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const loadAdminOverview = useCallback(async () => {
    if (!user || user.role !== 'ADMIN') {
      setLoading(false);
      return;
    }
    setError(null);
    try {
      const [dashData, venuesData, ownersData, usersData] = await Promise.all([
        apiFetch<AdminDashboardResponse>('/api/admin/dashboard', {
          onWakingDb: () => setWakingDb(true),
        }),
        apiFetch<{ items: AdminVenueRow[] }>('/api/admin/venues', {
          onWakingDb: () => setWakingDb(true),
        }),
        apiFetch<{ items: AdminOwnerRow[] }>('/api/admin/owners', {
          onWakingDb: () => setWakingDb(true),
        }),
        apiFetch<{ items: AdminUserRow[] }>('/api/admin/users', {
          onWakingDb: () => setWakingDb(true),
        }),
      ]);
      setDashboard(dashData);
      setVenues(venuesData.items ?? []);
      setOwners(ownersData.items ?? []);
      setAccounts(usersData.items ?? []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load admin console.');
    } finally {
      setWakingDb(false);
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authLoading) {
      void loadAdminOverview();
    }
  }, [authLoading, loadAdminOverview]);

  const sortedVenues = useMemo(() => {
    const factor = sortDir === 'ascending' ? 1 : -1;
    return [...venues].sort((a, b) => {
      if (sortKey === 'courtCount') {
        return factor * (a.courtCount - b.courtCount);
      }
      return factor * textCollator.compare(a[sortKey], b[sortKey]);
    });
  }, [venues, sortKey, sortDir]);

  const handleSort = (key: VenueSortKey, label: string) => {
    const nextDir: SortDir =
      sortKey === key && sortDir === 'ascending' ? 'descending' : 'ascending';
    setSortKey(key);
    setSortDir(nextDir);
    setSortAnnouncement(`Sorted by ${label}, ${nextDir}, ${venues.length} rows`);
  };

  const handleVenueAction = async (
    venueId: number,
    action: 'approve' | 'deny' | 'pause' | 'resume',
  ) => {
    setBusyKey(`venue-${venueId}`);
    setError(null);
    try {
      await apiFetch(`/api/admin/venues/${venueId}/${action}`, { method: 'POST' });
      await loadAdminOverview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : `Could not ${action} venue.`);
    } finally {
      setBusyKey(null);
    }
  };

  const handleOwnerAction = async (ownerUserId: number, action: 'approve' | 'reject') => {
    setBusyKey(`owner-${ownerUserId}`);
    setError(null);
    try {
      await apiFetch(`/api/admin/owners/${ownerUserId}/${action}`, { method: 'POST' });
      await loadAdminOverview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : `Could not ${action} owner.`);
    } finally {
      setBusyKey(null);
    }
  };

  const handleAccountStatus = async (userId: number, status: 'ACTIVE' | 'SUSPENDED') => {
    setBusyKey(`user-${userId}`);
    setError(null);
    try {
      await apiFetch(`/api/admin/users/${userId}/status`, {
        method: 'POST',
        body: { status },
      });
      await loadAdminOverview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update account status.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleOpenBookings = async () => {
    setError(null);
    setBusyKey('load-bookings');
    try {
      const data = await apiFetch<{ items: OwnerBookingItem[] }>('/api/admin/bookings');
      setPlatformBookings(data.items ?? []);
      setSubView('BOOKINGS');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load platform bookings.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleOpenVenueDrilldown = async (venueId: number) => {
    setError(null);
    setBusyKey(`drill-${venueId}`);
    try {
      const data = await apiFetch<AdminVenueDrilldownResponse>(
        `/api/admin/venues/${venueId}/dashboard`,
      );
      setDrilldown(data);
      setSubView('VENUE_DRILLDOWN');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not open venue dashboard.');
    } finally {
      setBusyKey(null);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="brutal-card" role="status">
        <span className="mono-metric">LOADING CITY ADMIN CONSOLE…</span>
      </div>
    );
  }

  if (!user || user.role !== 'ADMIN') {
    return (
      <section className="brutal-card" role="alert">
        <h1>City Admin Access Only</h1>
        <p>Sign in with your bootstrapped Admin Google account to access the City Admin Console.</p>
        <div>
          <Link to="/signin" className="brutal-btn brutal-btn--primary">
            Go to Sign In
          </Link>
        </div>
      </section>
    );
  }

  // Read-only venue drill-down reusing OwnerDashboardView with all mutation controls hidden
  if (subView === 'VENUE_DRILLDOWN' && drilldown) {
    return (
      <>
        <div>
          <button
            type="button"
            className="brutal-btn"
            onClick={() => {
              setSubView('OVERVIEW');
              setDrilldown(null);
            }}
          >
            ← Back to City Admin Console
          </button>
        </div>
        <OwnerDashboardView
          readOnly
          title={`${drilldown.venueName} — Read-Only View`}
          subtitle="City Admin read-only inspection. Booking approvals & denials are strictly owned by the court owner."
          initialDashboard={drilldown.dashboard}
          initialSchedule={drilldown.schedule}
          initialBookings={drilldown.bookings}
        />
      </>
    );
  }

  // Platform-wide bookings table (read-only)
  if (subView === 'BOOKINGS') {
    return (
      <>
        <div className="brutal-card-header">
          <div>
            <h1 className="page-title-lg">ALL CDO BOOKINGS (READ-ONLY)</h1>
            <p className="page-subtitle">
              Platform-wide booking ledger. Only court owners can approve or deny requests.
            </p>
          </div>
          <button type="button" className="brutal-btn" onClick={() => setSubView('OVERVIEW')}>
            ← Back to Overview
          </button>
        </div>

        <div className="table-wrapper" role="region" aria-label="Platform bookings table">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">ID</th>
                <th scope="col">Venue / Court</th>
                <th scope="col">Player</th>
                <th scope="col">Start (PHT)</th>
                <th scope="col">Total</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {platformBookings.map((b) => (
                <tr key={b.id}>
                  <td className="mono-metric">#{b.id}</td>
                  <td>
                    <strong>{b.venueName}</strong>
                    <div className="mono-metric">{b.courtCode}</div>
                  </td>
                  <td>{b.playerName}</td>
                  <td className="mono-metric">
                    {b.slotStartsUtc[0] ? formatManilaDateTime(b.slotStartsUtc[0]) : '—'}
                  </td>
                  <td className="mono-metric">{formatPhp(b.totalPhp)}</td>
                  <td>
                    <span className="brutal-badge">{b.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    );
  }

  const utilizationPct = dashboard
    ? calculateUtilizationPercent(dashboard.todayBookedHours, dashboard.todayAvailableHours)
    : 0;
  const total14d =
    dashboard?.dailyBookings.reduce((sum, pt) => sum + Number(pt.count ?? 0), 0) ?? 0;
  const pendingOwners = owners.filter((o) => o.status === 'PENDING_APPROVAL');

  return (
    <>
      <div className="page-header-block">
        {pendingOwners.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            <span className="brutal-badge brutal-badge--secondary">
              {pendingOwners.length} OWNER APPROVALS WAITING
            </span>
          </div>
        )}
        <h1 className="page-title-lg">CAGAYAN DE ORO PLATFORM OVERVIEW</h1>
        <p className="page-subtitle">
          Approve or pause court venues, review owner registrations, and inspect any venue dashboard
          in read-only mode.
        </p>
      </div>

      <DbWakingNotice visible={wakingDb} />

      {error && (
        <div className="form-alert form-alert--error" role="alert">
          {error}
        </div>
      )}

      {/* 3 Bento Cards (Section 8.2) */}
      {dashboard && (
        <section className="bento-grid" aria-label="Platform key metrics">
          {/* Bento 1: Bookings Graph + View Bookings button */}
          <article className="bento-card">
            <div className="brutal-card-header">
              <h2 style={{ fontSize: 'var(--text-headline-sm)' }}>Bookings (14 Days)</h2>
              <span className="mono-metric" style={{ fontWeight: 700 }}>
                {total14d}
              </span>
            </div>
            <BookingsBarChart
              data={dashboard.dailyBookings}
              caption="City-wide bookings per day (last 14 days)"
            />
            <button
              type="button"
              className="brutal-btn brutal-btn--primary"
              disabled={busyKey === 'load-bookings'}
              onClick={() => void handleOpenBookings()}
            >
              {busyKey === 'load-bookings' ? 'Loading…' : 'View Bookings'}
            </button>
          </article>

          {/* Bento 2: Today's Overall Booked Court Revenue + Booked Court-Hours */}
          <article className="bento-card">
            <div className="brutal-card-header">
              <h2 style={{ fontSize: 'var(--text-headline-sm)' }}>Today&apos;s Court Revenue</h2>
              <span className="brutal-badge brutal-badge--muted">BOOKED · NOT COLLECTED</span>
            </div>
            <div>
              <div className="bento-kpi mono-metric">
                {formatPhp(dashboard.todayBookedRevenuePhp)}
              </div>
              <p className="field-hint" style={{ marginBlockStart: '0.5rem' }}>
                Booked revenue across all CDO venues (online payments not yet live).
              </p>
            </div>
            <p className="mono-metric" style={{ fontWeight: 700 }}>
              BOOKED COURT-HOURS TODAY: {dashboard.todayBookedHours} HRS
            </p>
          </article>

          {/* Bento 3: Court Utilization Progress Ring */}
          <article className="bento-card">
            <div className="brutal-card-header">
              <h2 style={{ fontSize: 'var(--text-headline-sm)' }}>Court Utilization</h2>
              <span className="brutal-badge brutal-badge--secondary">TODAY</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <UtilizationRing percent={utilizationPct} label="City-wide court utilization today" />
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
        </section>
      )}

      {/* Sortable, Responsive Court Venues Table */}
      <section aria-labelledby="admin-venues-heading" style={{ display: 'grid', gap: '1rem' }}>
        <div className="brutal-card-header">
          <h2 id="admin-venues-heading">COURT VENUES (CLICK VENUE TO INSPECT READ-ONLY)</h2>
          <span className="mono-metric" style={{ fontSize: 'var(--text-mono-sm)' }}>
            {venues.length} TOTAL VENUES
          </span>
        </div>

        <div role="status" className="sr-only">
          {sortAnnouncement}
        </div>

        <div className="table-wrapper" role="region" aria-labelledby="admin-venues-heading">
          <table className="data-table">
            <caption className="sr-only">Cagayan de Oro court venues table</caption>
            <thead>
              <tr>
                <th scope="col" aria-sort={sortKey === 'name' ? sortDir : undefined}>
                  <button
                    type="button"
                    className="sort-btn"
                    title="Sort column"
                    onClick={() => handleSort('name', 'Venue')}
                  >
                    Venue
                  </button>
                </th>
                <th scope="col" aria-sort={sortKey === 'ownerName' ? sortDir : undefined}>
                  <button
                    type="button"
                    className="sort-btn"
                    title="Sort column"
                    onClick={() => handleSort('ownerName', 'Owner')}
                  >
                    Owner
                  </button>
                </th>
                <th scope="col" aria-sort={sortKey === 'courtCount' ? sortDir : undefined}>
                  <button
                    type="button"
                    className="sort-btn"
                    title="Sort column"
                    onClick={() => handleSort('courtCount', 'Courts')}
                  >
                    Courts
                  </button>
                </th>
                <th scope="col" aria-sort={sortKey === 'status' ? sortDir : undefined}>
                  <button
                    type="button"
                    className="sort-btn"
                    title="Sort column"
                    onClick={() => handleSort('status', 'Status')}
                  >
                    Status
                  </button>
                </th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {sortedVenues.map((v) => (
                <tr key={v.id}>
                  <td>
                    <button
                      type="button"
                      className="row-link-btn"
                      onClick={() => void handleOpenVenueDrilldown(v.id)}
                    >
                      {v.name}
                    </button>
                    <div className="field-hint">{v.address}</div>
                  </td>
                  <td>
                    <div>{v.ownerName}</div>
                    <div className="mono-metric" style={{ fontSize: 'var(--text-mono-sm)' }}>
                      {v.ownerEmail}
                    </div>
                  </td>
                  <td className="mono-metric">{v.courtCount}</td>
                  <td>
                    <span
                      className={`brutal-badge ${
                        v.status === 'ACTIVE'
                          ? 'brutal-badge--primary'
                          : v.status === 'PAUSED'
                            ? 'brutal-badge--secondary'
                            : 'brutal-badge--tertiary'
                      }`}
                    >
                      {v.status}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                      {v.status === 'PENDING' && (
                        <>
                          <button
                            type="button"
                            className="brutal-btn brutal-btn--primary"
                            disabled={busyKey === `venue-${v.id}`}
                            onClick={() => void handleVenueAction(v.id, 'approve')}
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            className="brutal-btn brutal-btn--danger"
                            disabled={busyKey === `venue-${v.id}`}
                            onClick={() => void handleVenueAction(v.id, 'deny')}
                          >
                            Deny
                          </button>
                        </>
                      )}
                      {v.status === 'ACTIVE' && (
                        <button
                          type="button"
                          className="brutal-btn"
                          disabled={busyKey === `venue-${v.id}`}
                          onClick={() => void handleVenueAction(v.id, 'pause')}
                        >
                          Pause
                        </button>
                      )}
                      {v.status === 'PAUSED' && (
                        <button
                          type="button"
                          className="brutal-btn brutal-btn--primary"
                          disabled={busyKey === `venue-${v.id}`}
                          onClick={() => void handleVenueAction(v.id, 'resume')}
                        >
                          Resume
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Owner Registration Approvals Queue */}
      <section aria-labelledby="admin-owners-heading" style={{ display: 'grid', gap: '1rem' }}>
        <div className="brutal-card-header">
          <h2 id="admin-owners-heading">COURT OWNER REGISTRATIONS</h2>
          <span className="brutal-badge brutal-badge--secondary">
            {pendingOwners.length} PENDING
          </span>
        </div>

        {owners.length === 0 ? (
          <div className="brutal-card">
            <p className="field-hint">No court owner registrations yet.</p>
          </div>
        ) : (
          <div className="table-wrapper" role="region" aria-labelledby="admin-owners-heading">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Applicant</th>
                  <th scope="col">Business &amp; Venue</th>
                  <th scope="col">Declared Courts</th>
                  <th scope="col">Status</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {owners.map((o) => (
                  <tr key={o.userId}>
                    <td>
                      <strong>{o.fullName}</strong>
                      <div className="mono-metric" style={{ fontSize: 'var(--text-mono-sm)' }}>
                        {o.email} · {o.phone}
                      </div>
                    </td>
                    <td>
                      <strong>{o.businessName}</strong>
                      <div className="field-hint">{o.venueAddress}</div>
                    </td>
                    <td className="mono-metric">{o.declaredCourtCount}</td>
                    <td>
                      <span className="brutal-badge">{o.status}</span>
                    </td>
                    <td>
                      {o.status === 'PENDING_APPROVAL' ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                          <button
                            type="button"
                            className="brutal-btn brutal-btn--primary"
                            disabled={busyKey === `owner-${o.userId}`}
                            onClick={() => void handleOwnerAction(o.userId, 'approve')}
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            className="brutal-btn brutal-btn--danger"
                            disabled={busyKey === `owner-${o.userId}`}
                            onClick={() => void handleOwnerAction(o.userId, 'reject')}
                          >
                            Reject
                          </button>
                        </div>
                      ) : (
                        <span className="field-hint">Reviewed</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Accounts Management (Suspend / Reactivate) */}
      <section
        className="deferred-section"
        aria-labelledby="admin-accounts-heading"
        style={{ display: 'grid', gap: '1rem' }}
      >
        <div className="brutal-card-header">
          <h2 id="admin-accounts-heading">USER &amp; OWNER ACCOUNTS</h2>
          <span className="mono-metric" style={{ fontSize: 'var(--text-mono-sm)' }}>
            {accounts.length} ACCOUNTS
          </span>
        </div>

        {accounts.length === 0 ? (
          <div className="brutal-card">
            <p className="field-hint">No player or owner accounts registered yet.</p>
          </div>
        ) : (
          <div className="table-wrapper" role="region" aria-labelledby="admin-accounts-heading">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">User</th>
                  <th scope="col">Role</th>
                  <th scope="col">Status</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((acc) => (
                  <tr key={acc.id}>
                    <td>
                      <strong>{acc.fullName}</strong>
                      <div className="mono-metric" style={{ fontSize: 'var(--text-mono-sm)' }}>
                        {acc.email} · {acc.phone}
                      </div>
                    </td>
                    <td>
                      <span className="brutal-badge brutal-badge--muted">{acc.role}</span>
                    </td>
                    <td>
                      <span
                        className={`brutal-badge ${
                          acc.status === 'ACTIVE'
                            ? 'brutal-badge--primary'
                            : acc.status === 'PENDING_APPROVAL'
                              ? 'brutal-badge--secondary'
                              : 'brutal-badge--tertiary'
                        }`}
                      >
                        {acc.status}
                      </span>
                    </td>
                    <td>
                      {acc.status === 'ACTIVE' && (
                        <button
                          type="button"
                          className="brutal-btn brutal-btn--danger brutal-btn--sm"
                          disabled={busyKey === `user-${acc.id}`}
                          onClick={() => void handleAccountStatus(acc.id, 'SUSPENDED')}
                        >
                          Suspend
                        </button>
                      )}
                      {acc.status === 'SUSPENDED' && (
                        <button
                          type="button"
                          className="brutal-btn brutal-btn--primary brutal-btn--sm"
                          disabled={busyKey === `user-${acc.id}`}
                          onClick={() => void handleAccountStatus(acc.id, 'ACTIVE')}
                        >
                          Reactivate
                        </button>
                      )}
                      {acc.status !== 'ACTIVE' && acc.status !== 'SUSPENDED' && (
                        <span className="field-hint">{acc.status}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

import { formatManilaDateTime } from '@shared/domain/slots';
import type { NotificationItem } from '@shared/types/api';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthContext';
import { ApiError, apiFetch } from '@/lib/api-client';

function resolveNotificationLink(
  type: string,
  role?: string,
): { to: string; label: string } | null {
  const upper = type.toUpperCase();
  if (upper === 'NEW_OWNER_SIGNUP' || upper === 'NEW_VENUE_SUBMITTED') {
    return { to: '/admin', label: 'Open Admin Console' };
  }
  if (
    upper === 'NEW_BOOKING_REQUEST' ||
    upper === 'PAYMENT_PROOF_SUBMITTED' ||
    upper === 'CANCEL_REQUESTED' ||
    upper.startsWith('VENUE_') ||
    upper === 'OWNER_ACTIVE'
  ) {
    return { to: '/owner', label: 'Open Owner Portal' };
  }
  if (
    upper.startsWith('BOOKING_') ||
    upper.startsWith('PAYMENT_') ||
    upper.startsWith('CANCEL_') ||
    upper.startsWith('REFUND_')
  ) {
    return { to: '/bookings', label: 'View My Bookings' };
  }
  if (role === 'OWNER') {
    return { to: '/owner', label: 'Open Owner Portal' };
  }
  if (role === 'ADMIN') {
    return { to: '/admin', label: 'Open Admin Console' };
  }
  return { to: '/bookings', label: 'View My Bookings' };
}

export function NotificationsPage() {
  const { user, loading: authLoading, refreshUnreadCount } = useAuth();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [marking, setMarking] = useState(false);

  const loadNotifications = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setError(null);
    try {
      const data = await apiFetch<{ items: NotificationItem[] }>('/api/notifications');
      setItems(data.items ?? []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load notifications.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authLoading) {
      void loadNotifications();
    }
  }, [authLoading, loadNotifications]);

  const handleMarkAllRead = async () => {
    setMarking(true);
    try {
      await apiFetch('/api/notifications/read', { method: 'POST' });
      await loadNotifications();
      await refreshUnreadCount();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not mark notifications read.');
    } finally {
      setMarking(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="brutal-card" role="status">
        <span className="mono-metric">LOADING NOTIFICATIONS…</span>
      </div>
    );
  }

  if (!user) {
    return (
      <section className="brutal-card">
        <h1>Notifications</h1>
        <p>Sign in to view booking approvals, payment instructions, and alerts.</p>
        <div>
          <Link to="/signin" className="brutal-btn brutal-btn--primary">
            Sign In
          </Link>
        </div>
      </section>
    );
  }

  const unreadCount = items.filter((n) => !n.readAt).length;

  return (
    <>
      <div className="brutal-card-header">
        <div>
          <h1 className="page-title-lg">NOTIFICATIONS</h1>
          <p className="mono-metric" style={{ color: 'var(--color-on-surface-muted)' }}>
            {unreadCount} UNREAD
          </p>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            className="brutal-btn brutal-btn--primary"
            disabled={marking}
            onClick={() => void handleMarkAllRead()}
          >
            {marking ? 'Marking…' : 'Mark All Read'}
          </button>
        )}
      </div>

      {error && (
        <div className="form-alert form-alert--error" role="alert">
          {error}
        </div>
      )}

      {items.length === 0 ? (
        <div className="brutal-card">
          <p>No notifications yet. You&apos;ll see booking approvals and payment requests here.</p>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '1rem' }}>
          {items.map((n) => {
            const target = resolveNotificationLink(n.type, user.role);
            return (
              <article
                key={n.id}
                className="brutal-card"
                style={!n.readAt ? { backgroundColor: 'var(--color-primary-tint)' } : undefined}
              >
                <div className="brutal-card-header">
                  <h2>{n.title}</h2>
                  <span className="mono-metric" style={{ fontSize: 'var(--text-mono-sm)' }}>
                    {formatManilaDateTime(n.createdAt)}
                  </span>
                </div>
                <p>{n.body}</p>
                {target && (
                  <div>
                    <Link to={target.to} className="brutal-btn brutal-btn--sm">
                      {target.label} &rarr;
                    </Link>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}

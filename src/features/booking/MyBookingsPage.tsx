import { formatPhp } from '@shared/domain/metrics';
import { formatManilaDateTime, formatManilaTime } from '@shared/domain/slots';
import type { CustomerBooking } from '@shared/types/api';
import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Temporal } from 'temporal-polyfill';
import { DbWakingNotice } from '@/components/ui/DbWakingNotice';
import { ModalDialog } from '@/components/ui/ModalDialog';
import { useAuth } from '@/features/auth/AuthContext';
import { ApiError, apiFetch } from '@/lib/api-client';
import { compressReceiptImage } from '@/lib/image-compress';

function statusBadgeClass(status: CustomerBooking['status']): string {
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

export function MyBookingsPage() {
  const { user, loading: authLoading, refreshUnreadCount } = useAuth();
  const [bookings, setBookings] = useState<CustomerBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [wakingDb, setWakingDb] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<number | null>(null);

  // Payment proof submission modal state
  const [proofTarget, setProofTarget] = useState<CustomerBooking | null>(null);
  const [refLast5, setRefLast5] = useState('');
  const [proofDataUrl, setProofDataUrl] = useState<string | null>(null);
  const [proofKb, setProofKb] = useState<number | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [proofError, setProofError] = useState<string | null>(null);
  const [proofSubmitting, setProofSubmitting] = useState(false);

  // Cancellation request modal state (for approved / paid bookings >= 3h before start)
  const [cancelReqTarget, setCancelReqTarget] = useState<CustomerBooking | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  // Refund proof viewer modal state
  const [refundViewTarget, setRefundViewTarget] = useState<CustomerBooking | null>(null);

  const loadBookings = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setError(null);
    try {
      const data = await apiFetch<{ items: CustomerBooking[] }>('/api/bookings/mine', {
        method: 'GET',
        onWakingDb: () => setWakingDb(true),
      });
      setBookings(data.items ?? []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load your bookings.');
    } finally {
      setWakingDb(false);
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authLoading) {
      void loadBookings();
    }
  }, [authLoading, loadBookings]);

  const handleDirectCancel = async (bookingId: number) => {
    setCancellingId(bookingId);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await apiFetch<{ mode?: string; message?: string }>(
        `/api/bookings/${bookingId}/cancel`,
        { method: 'POST', body: {} },
      );
      setStatusMessage(res.message ?? 'Booking cancelled.');
      await loadBookings();
      await refreshUnreadCount();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not cancel this booking.');
    } finally {
      setCancellingId(null);
    }
  };

  const handleCancelRequestSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!cancelReqTarget) {
      return;
    }
    setCancellingId(cancelReqTarget.id);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await apiFetch<{ mode?: string; message?: string }>(
        `/api/bookings/${cancelReqTarget.id}/cancel`,
        {
          method: 'POST',
          body: { reason: cancelReason.trim() || undefined },
        },
      );
      setCancelReqTarget(null);
      setCancelReason('');
      setStatusMessage(res.message ?? 'Cancellation request sent to the court owner for approval.');
      await loadBookings();
      await refreshUnreadCount();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not submit cancellation request.');
    } finally {
      setCancellingId(null);
    }
  };

  const openProofModal = (booking: CustomerBooking) => {
    setProofTarget(booking);
    setRefLast5(booking.paymentRefLast5 ?? '');
    setProofDataUrl(null);
    setProofKb(null);
    setProofError(null);
  };

  const handleReceiptFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      setProofDataUrl(null);
      setProofKb(null);
      return;
    }
    setProofError(null);
    setCompressing(true);
    try {
      const compressed = await compressReceiptImage(file);
      setProofDataUrl(compressed.dataUrl);
      setProofKb(Math.max(1, Math.round(compressed.approxBytes / 1024)));
    } catch (err) {
      setProofError(err instanceof Error ? err.message : 'Could not compress receipt image.');
      setProofDataUrl(null);
      setProofKb(null);
    } finally {
      setCompressing(false);
    }
  };

  const handleProofSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!proofTarget) {
      return;
    }
    const cleanRef = refLast5.trim();
    if (!cleanRef && !proofDataUrl) {
      setProofError(
        'Provide the last 5 digits of your reference number or attach a receipt photo.',
      );
      return;
    }
    setProofSubmitting(true);
    setProofError(null);
    setStatusMessage(null);
    try {
      await apiFetch(`/api/bookings/${proofTarget.id}/submit-payment`, {
        method: 'POST',
        body: {
          paymentRefLast5: cleanRef || undefined,
          paymentProofImage: proofDataUrl || undefined,
        },
      });
      setProofTarget(null);
      setRefLast5('');
      setProofDataUrl(null);
      setProofKb(null);
      setStatusMessage('Payment proof submitted to the court owner for verification.');
      await loadBookings();
      await refreshUnreadCount();
    } catch (err) {
      setProofError(err instanceof ApiError ? err.message : 'Could not submit payment proof.');
    } finally {
      setProofSubmitting(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="brutal-card" role="status">
        <span className="mono-metric">LOADING YOUR BOOKINGS…</span>
      </div>
    );
  }

  if (!user) {
    return (
      <section className="brutal-card" aria-labelledby="bookings-signin-heading">
        <div className="brutal-card-header">
          <h1 id="bookings-signin-heading" className="page-title-lg">
            My Bookings
          </h1>
          <span className="brutal-badge brutal-badge--secondary">SIGN IN REQUIRED</span>
        </div>
        <p>Sign in with your Google account to view your court holds and confirmed bookings.</p>
        <div>
          <Link to="/signin" className="brutal-btn brutal-btn--primary">
            Sign In with Google
          </Link>
        </div>
      </section>
    );
  }

  return (
    <>
      <div className="page-header-block">
        <h1 className="page-title-lg">MY BOOKINGS</h1>
        <p className="page-subtitle">
          Track your pending holds, submit offline payment proof, and manage cancellations.
        </p>
      </div>

      <DbWakingNotice visible={wakingDb} />

      <div className="payment-disclaimer" role="note">
        <strong>Payment &amp; Cancellation Policy:</strong> Online payment is coming soon. When a
        court owner requests payment, submit the last 5 digits of your reference number or a receipt
        screenshot here. You may cancel directly while payment is not yet approved; once approved,
        cancellation requests must be submitted at least <strong>3 hours before start time</strong>{' '}
        and require owner approval.
      </div>

      {statusMessage && (
        <div className="form-alert form-alert--success" role="status">
          {statusMessage}
        </div>
      )}

      {error && (
        <div className="form-alert form-alert--error" role="alert">
          {error}
        </div>
      )}

      {bookings.length === 0 ? (
        <section className="brutal-card">
          <p>You don&apos;t have any court bookings yet.</p>
          <div>
            <Link to="/" className="brutal-btn brutal-btn--primary">
              Browse CDO Courts
            </Link>
          </div>
        </section>
      ) : (
        <div style={{ display: 'grid', gap: '1.25rem' }}>
          {bookings.map((b) => {
            const firstSlot = b.slotStartsUtc[0];
            const hoursUntilStart = firstSlot
              ? (Temporal.Instant.from(firstSlot).epochMilliseconds - Date.now()) / 3_600_000
              : 0;
            const isActiveBooking = b.status === 'PENDING' || b.status === 'APPROVED';
            const canDirectCancel = b.status === 'PENDING' && b.paymentStatus !== 'PAID_OFFLINE';
            const needsOwnerCancelApproval = isActiveBooking && !canDirectCancel;
            const canSubmitProof =
              isActiveBooking &&
              (b.paymentStatus === 'REQUESTED' || b.paymentStatus === 'SUBMITTED');

            return (
              <article key={b.id} className="brutal-card">
                <div className="brutal-card-header">
                  <div>
                    <h2>
                      {b.venueName} — {b.courtCode}
                    </h2>
                    <p className="mono-metric" style={{ color: 'var(--color-on-surface-muted)' }}>
                      BOOKING #{b.id} · {b.venueAddress}
                    </p>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                    <span className={statusBadgeClass(b.status)}>{b.status}</span>
                    {b.paymentStatus === 'REQUESTED' && (
                      <span className="brutal-badge brutal-badge--tertiary">PAYMENT REQUESTED</span>
                    )}
                    {b.paymentStatus === 'SUBMITTED' && (
                      <span className="brutal-badge brutal-badge--secondary">PROOF SUBMITTED</span>
                    )}
                    {b.paymentStatus === 'PAID_OFFLINE' && (
                      <span className="brutal-badge brutal-badge--primary">PAID</span>
                    )}
                    {b.cancelRequestStatus === 'REQUESTED' && (
                      <span className="brutal-badge brutal-badge--tertiary">CANCEL REQUESTED</span>
                    )}
                  </div>
                </div>

                <div className="mono-metric" style={{ display: 'grid', gap: '0.25rem' }}>
                  {firstSlot && (
                    <span>
                      START: {formatManilaDateTime(firstSlot)} (
                      {b.slotStartsUtc.map((s) => formatManilaTime(s)).join(', ')})
                    </span>
                  )}
                  <span>TOTAL: {formatPhp(b.totalPhp)}</span>
                  {b.paymentRefLast5 && <span>PAYMENT REF (LAST 5): {b.paymentRefLast5}</span>}
                </div>

                {(b.status === 'APPROVED' ||
                  b.paymentStatus === 'REQUESTED' ||
                  b.paymentStatus === 'SUBMITTED') && (
                  <div className="payment-disclaimer">
                    <strong>Venue Payment Instructions:</strong> {b.paymentInstructions}
                  </div>
                )}

                {b.status === 'DENIED' && b.denialReasonCode && (
                  <div className="form-alert form-alert--error">
                    <strong>Denial Reason:</strong> {b.denialReasonCode.replaceAll('_', ' ')}
                    {b.note ? ` — ${b.note}` : ''}
                  </div>
                )}

                {b.cancelRequestStatus === 'DECLINED' && isActiveBooking && (
                  <div className="form-alert form-alert--error">
                    Your cancellation request was declined by the court owner.
                  </div>
                )}

                {b.status === 'CANCELLED' && (b.refundRefLast5 || b.refundProofImage) && (
                  <div className="payment-disclaimer">
                    <strong>Refund Proof Provided by Owner:</strong>{' '}
                    {b.refundRefLast5 ? `Ref # (last 5): ${b.refundRefLast5}. ` : ''}
                    {b.refundProofImage && (
                      <button
                        type="button"
                        className="brutal-btn brutal-btn--sm"
                        style={{ marginInlineStart: '0.5rem' }}
                        onClick={() => setRefundViewTarget(b)}
                      >
                        View Refund Receipt
                      </button>
                    )}
                  </div>
                )}

                {isActiveBooking && (
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      gap: '0.75rem',
                    }}
                  >
                    {canSubmitProof && (
                      <button
                        type="button"
                        className="brutal-btn brutal-btn--primary"
                        onClick={() => openProofModal(b)}
                      >
                        {b.paymentStatus === 'SUBMITTED'
                          ? 'Update Payment Proof'
                          : 'Submit Payment Proof'}
                      </button>
                    )}

                    {canDirectCancel && (
                      <button
                        type="button"
                        className="brutal-btn brutal-btn--danger"
                        disabled={cancellingId === b.id}
                        onClick={() => void handleDirectCancel(b.id)}
                      >
                        {cancellingId === b.id ? 'Cancelling…' : 'Cancel Booking'}
                      </button>
                    )}

                    {needsOwnerCancelApproval &&
                      b.cancelRequestStatus !== 'REQUESTED' &&
                      (hoursUntilStart >= 3 ? (
                        <button
                          type="button"
                          className="brutal-btn brutal-btn--danger"
                          disabled={cancellingId === b.id}
                          onClick={() => {
                            setCancelReason('');
                            setCancelReqTarget(b);
                          }}
                        >
                          Request Cancellation
                        </button>
                      ) : (
                        <span className="field-hint">
                          Cancellation requests are closed within 3 hours of start time.
                        </span>
                      ))}

                    {b.cancelRequestStatus === 'REQUESTED' && (
                      <span className="field-hint">
                        Awaiting court owner approval for your cancellation request.
                      </span>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Submit Payment Proof Dialog */}
      <ModalDialog
        open={Boolean(proofTarget)}
        title={proofTarget ? `Payment Proof — ${proofTarget.venueName}` : 'Submit Payment Proof'}
        onClose={() => setProofTarget(null)}
      >
        <form className="form-stack" onSubmit={(e) => void handleProofSubmit(e)}>
          {proofError && (
            <div className="form-alert form-alert--error" role="alert">
              {proofError}
            </div>
          )}

          {proofTarget && (
            <p className="field-hint">
              <strong>{proofTarget.courtCode}</strong> · Total due:{' '}
              <strong>{formatPhp(proofTarget.totalPhp)}</strong>. Provide the last 5 characters of
              your GCash/bank reference number, a receipt screenshot, or both.
            </p>
          )}

          <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
            <label htmlFor="payment-ref-last5" className="field-label">
              Last 5 Digits / Characters of Reference #
            </label>
            <input
              id="payment-ref-last5"
              type="text"
              className="brutal-input mono-metric"
              maxLength={5}
              placeholder="e.g. 48291"
              value={refLast5}
              onChange={(e) => setRefLast5(e.target.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 5))}
            />
          </div>

          <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
            <label htmlFor="payment-receipt-file" className="field-label">
              Receipt Screenshot (Auto-Compressed for Fast Proof)
            </label>
            <input
              id="payment-receipt-file"
              type="file"
              accept="image/*"
              className="brutal-input"
              onChange={(e) => void handleReceiptFileChange(e)}
            />
          </div>

          {compressing && (
            <p className="mono-metric" role="status">
              COMPRESSING RECEIPT IMAGE…
            </p>
          )}

          {proofDataUrl && (
            <div>
              <p
                className="mono-metric"
                style={{ fontSize: 'var(--text-mono-sm)', marginBlockEnd: '0.35rem' }}
              >
                COMPRESSED PREVIEW ({proofKb} KB JPEG)
              </p>
              <img
                src={proofDataUrl}
                alt="Compressed payment receipt preview"
                className="receipt-preview-img"
              />
            </div>
          )}

          <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
            <button type="button" className="brutal-btn" onClick={() => setProofTarget(null)}>
              Cancel
            </button>
            <button
              type="submit"
              className="brutal-btn brutal-btn--primary"
              disabled={proofSubmitting || compressing}
            >
              {proofSubmitting ? 'Submitting…' : 'Send Proof to Owner'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Request Cancellation Dialog */}
      <ModalDialog
        open={Boolean(cancelReqTarget)}
        title="Request Booking Cancellation"
        onClose={() => setCancelReqTarget(null)}
      >
        <form className="form-stack" onSubmit={(e) => void handleCancelRequestSubmit(e)}>
          <p className="field-hint">
            Because this booking is already approved, cancellation requires the court owner&apos;s
            approval. You will receive an alert once the owner responds.
          </p>

          <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
            <label htmlFor="cancel-reason" className="field-label">
              Reason for Cancellation (Optional)
            </label>
            <textarea
              id="cancel-reason"
              className="brutal-input"
              rows={3}
              maxLength={300}
              placeholder="Briefly explain why you need to cancel"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
            <button type="button" className="brutal-btn" onClick={() => setCancelReqTarget(null)}>
              Keep Booking
            </button>
            <button
              type="submit"
              className="brutal-btn brutal-btn--danger"
              disabled={cancellingId !== null}
            >
              {cancellingId !== null ? 'Sending…' : 'Send Cancellation Request'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Refund Proof Viewer Dialog */}
      <ModalDialog
        open={Boolean(refundViewTarget)}
        title={
          refundViewTarget ? `Refund Receipt — ${refundViewTarget.venueName}` : 'Refund Receipt'
        }
        onClose={() => setRefundViewTarget(null)}
      >
        {refundViewTarget && (
          <div className="form-stack">
            <div className="mono-metric" style={{ display: 'grid', gap: '0.25rem' }}>
              <span>
                COURT: {refundViewTarget.venueName} ({refundViewTarget.courtCode})
              </span>
              <span>AMOUNT: {formatPhp(refundViewTarget.totalPhp)}</span>
              <span>
                REFUND REF (LAST 5):{' '}
                <strong>{refundViewTarget.refundRefLast5 || 'Not provided'}</strong>
              </span>
            </div>
            {refundViewTarget.refundProofImage && (
              <img
                src={refundViewTarget.refundProofImage}
                alt={`Refund receipt from ${refundViewTarget.venueName}`}
                className="receipt-preview-img"
              />
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="brutal-btn"
                onClick={() => setRefundViewTarget(null)}
              >
                Close
              </button>
            </div>
          </div>
        )}
      </ModalDialog>
    </>
  );
}

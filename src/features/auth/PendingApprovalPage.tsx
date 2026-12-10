import { useNavigate } from 'react-router-dom';
import { useAuth } from './AuthContext';

export function PendingApprovalPage() {
  const { user, logout, refreshUser } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="auth-shell">
      <section className="brutal-card" aria-labelledby="pending-heading">
        <div className="brutal-card-header">
          <h1 id="pending-heading" className="page-title-lg">
            WAITING FOR ADMIN APPROVAL
          </h1>
          <span className="brutal-badge brutal-badge--tertiary">PENDING APPROVAL</span>
        </div>

        <p>
          Thanks for registering your pickleball venue{user ? `, ${user.fullName}` : ''}! A DinkToGo
          city admin is reviewing your court owner registration. Once approved, you&apos;ll get full
          access to the Court Owner Portal.
        </p>

        {user && (
          <p className="mono-metric" style={{ color: 'var(--color-on-surface-muted)' }}>
            ACCOUNT: {user.email} · ROLE: {user.role} · STATUS: {user.status}
          </p>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem' }}>
          <button
            type="button"
            className="brutal-btn brutal-btn--primary"
            onClick={() => void refreshUser()}
          >
            Check Approval Status
          </button>
          <button
            type="button"
            className="brutal-btn"
            onClick={() => {
              void logout().then(() => navigate('/', { replace: true }));
            }}
          >
            Sign Out
          </button>
        </div>
      </section>
    </div>
  );
}

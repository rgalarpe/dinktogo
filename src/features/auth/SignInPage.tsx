import type { AuthUser } from '@shared/types/api';
import { useCallback, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DbWakingNotice } from '@/components/ui/DbWakingNotice';
import { ApiError, apiFetch } from '@/lib/api-client';
import { useAuth } from './AuthContext';
import { GoogleSignInButton } from './GoogleSignInButton';

const SEEDED_DEMO_OWNERS = [
  {
    email: 'owner.downtown@dinktogo.demo',
    label: 'Marco V. (Limketkai, SM Downtown, Centrio, Divisoria)',
  },
  {
    email: 'owner.uptown@dinktogo.demo',
    label: 'Clarisse R. (Xavier Estates, Pueblo de Oro, Macasandig)',
  },
  { email: 'owner.west@dinktogo.demo', label: 'Paolo D. (Carmen Sports Hub, Bulua Pavilion)' },
] as const;

export function SignInPage() {
  const navigate = useNavigate();
  const { setUser } = useAuth();
  const [signingIn, setSigningIn] = useState(false);
  const [wakingDb, setWakingDb] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Seeded demo court owner login (strictly for existing demo courts; new owners use Google OAuth)
  const [demoOwnerEmail, setDemoOwnerEmail] = useState('');
  const [demoLoading, setDemoLoading] = useState(false);

  const redirectForUser = useCallback(
    (user: AuthUser) => {
      setUser(user);
      if (user.status === 'PENDING_APPROVAL') {
        navigate('/pending-approval', { replace: true });
      } else if (user.role === 'ADMIN') {
        navigate('/admin', { replace: true });
      } else if (user.role === 'OWNER') {
        navigate('/owner', { replace: true });
      } else {
        navigate('/', { replace: true });
      }
    },
    [navigate, setUser],
  );

  const handleGoogleLogin = useCallback(
    async (credential: string, nonce: string) => {
      setError(null);
      setSigningIn(true);
      setWakingDb(false);
      try {
        const res = await apiFetch<{ user: AuthUser }>('/api/auth/google', {
          method: 'POST',
          body: { credential, nonce },
          onWakingDb: () => setWakingDb(true),
        });
        redirectForUser(res.user);
      } catch (err) {
        if (err instanceof ApiError) {
          if (err.code === 'DB_WAKING_UP') {
            setWakingDb(true);
          }
          setError(err.message);
        } else {
          setError('Could not sign in right now. Please try again.');
        }
      } finally {
        setSigningIn(false);
      }
    },
    [redirectForUser],
  );

  const handleDemoOwnerLogin = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setDemoLoading(true);
    setWakingDb(false);
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/auth/demo-owner', {
        method: 'POST',
        body: { email: demoOwnerEmail.trim() },
        onWakingDb: () => setWakingDb(true),
      });
      redirectForUser(res.user);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Could not sign in with that demo owner email.');
      }
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div className="auth-shell">
      <div className="page-header-block">
        <span className="brutal-badge brutal-badge--primary" style={{ alignSelf: 'flex-start' }}>
          RETURNING PLAYERS, OWNERS &amp; ADMINS
        </span>
        <h1 className="page-title-lg">SIGN IN TO DINKTOGO</h1>
        <p className="page-subtitle">
          Use the same Google account you verified during signup. Sessions last 8 hours via HttpOnly
          signed cookies.
        </p>
      </div>

      <DbWakingNotice visible={wakingDb} />

      {error && (
        <div className="form-alert form-alert--error" role="alert">
          <span role="img" aria-label="Error">
            ⚠️
          </span>{' '}
          {error}
        </div>
      )}

      <section className="brutal-card" aria-labelledby="signin-card-heading">
        <div className="brutal-card-header">
          <h2 id="signin-card-heading">Google Sign-In</h2>
          <span className="brutal-badge brutal-badge--secondary">PASSWORDLESS</span>
        </div>

        <GoogleSignInButton
          text="signin_with"
          onCredential={(cred, nonce) => void handleGoogleLogin(cred, nonce)}
          onError={setError}
        />

        {signingIn && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }} role="status">
            <span className="spinner" aria-hidden="true" />
            <span className="mono-metric">SIGNING IN…</span>
          </div>
        )}

        <p className="field-hint">
          New to DinkToGo? <Link to="/signup">Create a player or court owner account</Link>.
        </p>
      </section>

      {/* Seeded Dummy Court Owners Only */}
      <section className="brutal-card" aria-labelledby="demo-owner-heading">
        <div className="brutal-card-header">
          <h2 id="demo-owner-heading">Seeded Court Owner Sign-In</h2>
          <span className="brutal-badge brutal-badge--muted">DEV DEMO COURTS ONLY</span>
        </div>

        <p className="field-hint">
          For testing the pre-seeded CDO courts without a separate Google account. Newly registered
          court owners must sign in with Google OAuth above.
        </p>

        <form className="form-stack" onSubmit={(e) => void handleDemoOwnerLogin(e)}>
          <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
            <label htmlFor="demo-owner-email" className="field-label">
              Seeded Owner Email
            </label>
            <input
              id="demo-owner-email"
              name="demoOwnerEmail"
              type="email"
              className="brutal-input"
              required
              spellCheck={false}
              placeholder="owner.downtown@dinktogo.demo"
              value={demoOwnerEmail}
              onChange={(e) => setDemoOwnerEmail(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            {SEEDED_DEMO_OWNERS.map((owner) => (
              <button
                key={owner.email}
                type="button"
                className="brutal-badge"
                style={{ cursor: 'pointer' }}
                onClick={() => setDemoOwnerEmail(owner.email)}
              >
                {owner.email}
              </button>
            ))}
          </div>

          <div>
            <button type="submit" className="brutal-btn brutal-btn--primary" disabled={demoLoading}>
              {demoLoading ? 'Signing In…' : 'Sign In as Seeded Owner'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

import type { AuthUser } from '@shared/types/api';
import { useCallback, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DbWakingNotice } from '@/components/ui/DbWakingNotice';
import { ApiError, apiFetch } from '@/lib/api-client';
import { useAuth } from './AuthContext';
import { GoogleSignInButton } from './GoogleSignInButton';

export function SignInPage() {
  const navigate = useNavigate();
  const { setUser } = useAuth();
  const [signingIn, setSigningIn] = useState(false);
  const [wakingDb, setWakingDb] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    </div>
  );
}

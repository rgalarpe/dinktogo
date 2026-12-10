import { signupSchema } from '@shared/schemas/auth';
import type { AuthUser } from '@shared/types/api';
import { useCallback, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DbWakingNotice } from '@/components/ui/DbWakingNotice';
import { ApiError, apiFetch } from '@/lib/api-client';
import { useFormAriaSync } from '@/lib/use-form-aria';
import { useAuth } from './AuthContext';
import { GoogleSignInButton } from './GoogleSignInButton';

type SignupRole = 'USER' | 'OWNER';

interface VerifyGoogleResponse {
  email: string;
  suggestedName?: string;
}

export function SignupPage() {
  const navigate = useNavigate();
  const { setUser } = useAuth();
  const formRef = useRef<HTMLFormElement | null>(null);
  useFormAriaSync(formRef);

  const [role, setRole] = useState<SignupRole>('USER');
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);
  const [verifyingGoogle, setVerifyingGoogle] = useState(false);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('Cagayan de Oro');

  // Court Owner fields
  const [businessName, setBusinessName] = useState('');
  const [venueAddress, setVenueAddress] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [declaredCourtCount, setDeclaredCourtCount] = useState('2');

  const [submitting, setSubmitting] = useState(false);
  const [wakingDb, setWakingDb] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  const handleGoogleCredential = useCallback(async (credential: string, nonce: string) => {
    setFormError(null);
    setVerifyingGoogle(true);
    try {
      const result = await apiFetch<VerifyGoogleResponse>('/api/verify-google', {
        method: 'POST',
        body: { credential, nonce },
      });
      setVerifiedEmail(result.email);
      if (result.suggestedName) {
        setFullName((prev) => (prev.trim().length === 0 ? (result.suggestedName ?? '') : prev));
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(err.message);
      } else {
        setFormError('Could not verify your Google email. Please try again.');
      }
    } finally {
      setVerifyingGoogle(false);
    }
  }, []);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);
    setFieldErrors({});

    if (!verifiedEmail) {
      setFormError('Please verify your email with Google first.');
      return;
    }

    const rawPayload =
      role === 'OWNER'
        ? {
            role: 'OWNER' as const,
            fullName,
            phone,
            city,
            businessName,
            venueAddress,
            contactNumber,
            declaredCourtCount: Number(declaredCourtCount),
          }
        : {
            role: 'USER' as const,
            fullName,
            phone,
            city,
          };

    const clientCheck = signupSchema.safeParse(rawPayload);
    if (!clientCheck.success) {
      const nextErrors: Record<string, string[]> = {};
      for (const issue of clientCheck.error.issues) {
        const key = issue.path.join('.') || '_root';
        const list = nextErrors[key] ?? [];
        list.push(issue.message);
        nextErrors[key] = list;
      }
      setFieldErrors(nextErrors);
      setFormError('Please fix the highlighted fields before creating your account.');
      return;
    }

    setSubmitting(true);
    setWakingDb(false);
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/signup', {
        method: 'POST',
        body: clientCheck.data,
        onWakingDb: () => setWakingDb(true),
      });

      setUser(res.user);
      if (res.user.status === 'PENDING_APPROVAL') {
        navigate('/pending-approval', { replace: true });
      } else {
        navigate('/', { replace: true });
      }
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'DB_WAKING_UP') {
          setWakingDb(true);
        }
        setFormError(err.message);
        if (err.fieldErrors) {
          setFieldErrors(err.fieldErrors);
        }
      } else {
        setFormError('Could not complete signup. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-shell">
      <div className="page-header-block">
        <span className="brutal-badge brutal-badge--secondary" style={{ alignSelf: 'flex-start' }}>
          ONE-TIME GOOGLE EMAIL VERIFICATION
        </span>
        <h1 className="page-title-lg">CREATE YOUR DINKTOGO ACCOUNT</h1>
        <p className="page-subtitle">
          Verify your email with Google once, then fill in your player or court owner profile. No
          passwords to remember.
        </p>
      </div>

      <DbWakingNotice visible={wakingDb} />

      {formError && (
        <div className="form-alert form-alert--error" role="alert">
          <span role="img" aria-label="Error">
            ⚠️
          </span>{' '}
          {formError}
        </div>
      )}

      {/* Step 1: Google Verification */}
      <section className="brutal-card" aria-labelledby="step-1-heading">
        <div className="brutal-card-header">
          <h2 id="step-1-heading">1. Verify Email with Google</h2>
          {verifiedEmail ? (
            <span className="brutal-badge brutal-badge--primary">VERIFIED BY GOOGLE</span>
          ) : (
            <span className="brutal-badge brutal-badge--muted">REQUIRED FIRST</span>
          )}
        </div>

        {!verifiedEmail ? (
          <>
            <p className="field-hint">
              We use Google strictly as a one-time email verifier to pre-fill and lock your email
              address.
            </p>
            <GoogleSignInButton
              text="continue_with"
              onCredential={(cred, nonce) => void handleGoogleCredential(cred, nonce)}
              onError={setFormError}
            />
            {verifyingGoogle && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }} role="status">
                <span className="spinner" aria-hidden="true" />
                <span className="mono-metric">VERIFYING GOOGLE TOKEN…</span>
              </div>
            )}
          </>
        ) : (
          <div className="verified-email-row">
            <p className="mono-metric">
              Verified as <strong>{verifiedEmail}</strong>
            </p>
            <button
              type="button"
              className="brutal-btn"
              onClick={() => {
                setVerifiedEmail(null);
                setFormError(null);
              }}
            >
              Use Different Google Account
            </button>
          </div>
        )}
      </section>

      {/* Step 2: Profile Form */}
      <section className="brutal-card" aria-labelledby="step-2-heading">
        <div className="brutal-card-header">
          <h2 id="step-2-heading">2. Complete Your Profile</h2>
          <span className="mono-metric" style={{ fontSize: 'var(--text-mono-sm)' }}>
            FIELDS MARKED * ARE REQUIRED
          </span>
        </div>

        <form ref={formRef} className="form-stack" onSubmit={(e) => void handleSubmit(e)}>
          <fieldset className="role-fieldset">
            <legend className="role-legend">Account Type *</legend>

            <div className="role-option">
              <input
                id="role-user"
                type="radio"
                name="role"
                value="USER"
                checked={role === 'USER'}
                onChange={() => setRole('USER')}
              />
              <label htmlFor="role-user" style={{ cursor: 'pointer' }}>
                <strong>Player (Customer)</strong>
                <span className="field-hint" style={{ display: 'block' }}>
                  Browse CDO courts &amp; request bookings immediately.
                </span>
              </label>
            </div>

            <div className="role-option">
              <input
                id="role-owner"
                type="radio"
                name="role"
                value="OWNER"
                checked={role === 'OWNER'}
                onChange={() => setRole('OWNER')}
              />
              <label htmlFor="role-owner" style={{ cursor: 'pointer' }}>
                <strong>Court Owner</strong>
                <span className="field-hint" style={{ display: 'block' }}>
                  Manage your venue &amp; approve bookings (requires admin approval).
                </span>
              </label>
            </div>
          </fieldset>

          {/* Locked Email Field */}
          <div className="field">
            <div className="verified-email-row">
              <label htmlFor="signup-email" className="field-label">
                Email Address <span aria-hidden="true">*</span>
              </label>
              {verifiedEmail && (
                <span className="brutal-badge brutal-badge--primary">LOCKED · VERIFIED</span>
              )}
            </div>
            <span id="signup-email-hint" className="field-hint">
              Locked from your Google verification cookie.
            </span>
            <input
              id="signup-email"
              name="email"
              type="email"
              className="brutal-input"
              value={verifiedEmail ?? ''}
              readOnly
              required
              spellCheck={false}
              autoComplete="email"
              placeholder="Complete Step 1 above to unlock"
              aria-describedby="signup-email-hint"
            />
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="signup-fullname" className="field-label">
                Full Name <span aria-hidden="true">*</span>
              </label>
              <span id="signup-fullname-hint" className="field-hint">
                Shown to court owners on your bookings.
              </span>
              <input
                id="signup-fullname"
                name="fullName"
                type="text"
                className="brutal-input"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                minLength={2}
                maxLength={150}
                autoComplete="name"
                enterKeyHint="next"
                aria-describedby="signup-fullname-hint"
                aria-invalid={fieldErrors.fullName ? 'true' : undefined}
                data-error="signup-fullname-error"
              />
              <div
                id="signup-fullname-error"
                className={`error-msg${fieldErrors.fullName ? ' error-msg--visible' : ''}`}
              >
                <span role="img" aria-label="Error">
                  ❌
                </span>{' '}
                {fieldErrors.fullName?.[0] ?? 'Enter your full name (at least 2 characters).'}
              </div>
            </div>

            <div className="field">
              <label htmlFor="signup-phone" className="field-label">
                PH Mobile Number <span aria-hidden="true">*</span>
              </label>
              <span id="signup-phone-hint" className="field-hint">
                Format: 0917 123 4567 or +639171234567
              </span>
              <input
                id="signup-phone"
                name="phone"
                type="tel"
                inputMode="tel"
                className="brutal-input"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
                autoComplete="tel"
                enterKeyHint="next"
                placeholder="0917 123 4567"
                aria-describedby="signup-phone-hint"
                aria-invalid={fieldErrors.phone ? 'true' : undefined}
                data-error="signup-phone-error"
              />
              <div
                id="signup-phone-error"
                className={`error-msg${fieldErrors.phone ? ' error-msg--visible' : ''}`}
              >
                <span role="img" aria-label="Error">
                  ❌
                </span>{' '}
                {fieldErrors.phone?.[0] ??
                  'Enter a valid Philippine mobile number (09XXXXXXXXX or +639XXXXXXXXX).'}
              </div>
            </div>
          </div>

          <div className="field">
            <label htmlFor="signup-city" className="field-label">
              City <span aria-hidden="true">*</span>
            </label>
            <input
              id="signup-city"
              name="city"
              type="text"
              className="brutal-input"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              required
              minLength={2}
              autoComplete="address-level2"
              enterKeyHint={role === 'OWNER' ? 'next' : 'done'}
              aria-invalid={fieldErrors.city ? 'true' : undefined}
              data-error="signup-city-error"
            />
            <div
              id="signup-city-error"
              className={`error-msg${fieldErrors.city ? ' error-msg--visible' : ''}`}
            >
              <span role="img" aria-label="Error">
                ❌
              </span>{' '}
              {fieldErrors.city?.[0] ?? 'City is required.'}
            </div>
          </div>

          {role === 'OWNER' && (
            <>
              <div className="brutal-card-header">
                <h3>Court Venue Details</h3>
                <span className="brutal-badge brutal-badge--tertiary">ADMIN APPROVAL REQUIRED</span>
              </div>

              <div className="field">
                <label htmlFor="owner-business" className="field-label">
                  Business / Venue Name <span aria-hidden="true">*</span>
                </label>
                <input
                  id="owner-business"
                  name="businessName"
                  type="text"
                  className="brutal-input"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  required
                  minLength={2}
                  autoComplete="organization"
                  enterKeyHint="next"
                  aria-invalid={fieldErrors.businessName ? 'true' : undefined}
                  data-error="owner-business-error"
                />
                <div
                  id="owner-business-error"
                  className={`error-msg${fieldErrors.businessName ? ' error-msg--visible' : ''}`}
                >
                  <span role="img" aria-label="Error">
                    ❌
                  </span>{' '}
                  {fieldErrors.businessName?.[0] ?? 'Enter your business or venue name.'}
                </div>
              </div>

              <div className="field">
                <label htmlFor="owner-address" className="field-label">
                  Venue Address <span aria-hidden="true">*</span>
                </label>
                <input
                  id="owner-address"
                  name="venueAddress"
                  type="text"
                  className="brutal-input"
                  value={venueAddress}
                  onChange={(e) => setVenueAddress(e.target.value)}
                  required
                  minLength={5}
                  autoComplete="street-address"
                  enterKeyHint="next"
                  aria-invalid={fieldErrors.venueAddress ? 'true' : undefined}
                  data-error="owner-address-error"
                />
                <div
                  id="owner-address-error"
                  className={`error-msg${fieldErrors.venueAddress ? ' error-msg--visible' : ''}`}
                >
                  <span role="img" aria-label="Error">
                    ❌
                  </span>{' '}
                  {fieldErrors.venueAddress?.[0] ?? 'Enter the full venue address.'}
                </div>
              </div>

              <div className="form-grid-2">
                <div className="field">
                  <label htmlFor="owner-contact" className="field-label">
                    Venue Contact Number <span aria-hidden="true">*</span>
                  </label>
                  <span id="owner-contact-hint" className="field-hint">
                    PH mobile format for player inquiries.
                  </span>
                  <input
                    id="owner-contact"
                    name="contactNumber"
                    type="tel"
                    inputMode="tel"
                    className="brutal-input"
                    value={contactNumber}
                    onChange={(e) => setContactNumber(e.target.value)}
                    required
                    autoComplete="tel"
                    enterKeyHint="next"
                    placeholder="0917 555 0199"
                    aria-describedby="owner-contact-hint"
                    aria-invalid={fieldErrors.contactNumber ? 'true' : undefined}
                    data-error="owner-contact-error"
                  />
                  <div
                    id="owner-contact-error"
                    className={`error-msg${fieldErrors.contactNumber ? ' error-msg--visible' : ''}`}
                  >
                    <span role="img" aria-label="Error">
                      ❌
                    </span>{' '}
                    {fieldErrors.contactNumber?.[0] ?? 'Enter a valid PH mobile number.'}
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="owner-courts" className="field-label">
                    Number of Courts <span aria-hidden="true">*</span>
                  </label>
                  <span id="owner-courts-hint" className="field-hint">
                    Between 1 and 100 courts.
                  </span>
                  <input
                    id="owner-courts"
                    name="declaredCourtCount"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={100}
                    className="brutal-input mono-metric"
                    value={declaredCourtCount}
                    onChange={(e) => setDeclaredCourtCount(e.target.value)}
                    required
                    enterKeyHint="done"
                    aria-describedby="owner-courts-hint"
                    aria-invalid={fieldErrors.declaredCourtCount ? 'true' : undefined}
                    data-error="owner-courts-error"
                  />
                  <div
                    id="owner-courts-error"
                    className={`error-msg${fieldErrors.declaredCourtCount ? ' error-msg--visible' : ''}`}
                  >
                    <span role="img" aria-label="Error">
                      ❌
                    </span>{' '}
                    {fieldErrors.declaredCourtCount?.[0] ?? 'Enter a whole number from 1 to 100.'}
                  </div>
                </div>
              </div>
            </>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '1rem' }}>
            <button type="submit" className="brutal-btn brutal-btn--primary" aria-busy={submitting}>
              {submitting
                ? 'Creating Account…'
                : role === 'OWNER'
                  ? 'Submit Owner Registration'
                  : 'Create Player Account'}
            </button>
            <Link to="/signin">Already registered? Sign in</Link>
          </div>
        </form>
      </section>
    </div>
  );
}

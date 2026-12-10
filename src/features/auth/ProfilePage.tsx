import { updateProfileSchema } from '@shared/schemas/owner';
import type { AuthUser } from '@shared/types/api';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthContext';
import { ApiError, apiFetch } from '@/lib/api-client';

export function ProfilePage() {
  const { user, loading, setUser } = useAuth();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('Cagayan de Oro');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setFullName(user.fullName);
      setPhone(user.phone);
      setCity(user.city);
    }
  }, [user]);

  if (loading) {
    return (
      <div className="brutal-card" role="status">
        <span className="mono-metric">LOADING PROFILE…</span>
      </div>
    );
  }

  if (!user) {
    return (
      <section className="brutal-card">
        <h1>Profile Settings</h1>
        <p>Sign in to update your contact details.</p>
        <div>
          <Link to="/signin" className="brutal-btn brutal-btn--primary">
            Sign In
          </Link>
        </div>
      </section>
    );
  }

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const parsed = updateProfileSchema.safeParse({ fullName, phone, city });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please check your inputs.');
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/me', {
        method: 'PUT',
        body: parsed.data,
      });
      setUser(res.user);
      setSuccess('Your profile information has been updated.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="brutal-card" aria-labelledby="profile-heading">
      <div className="brutal-card-header">
        <div>
          <h1 id="profile-heading" className="page-title-lg">
            MY PROFILE
          </h1>
          <p className="field-hint">Update your name, PH mobile number, and city.</p>
        </div>
        <span className="brutal-badge brutal-badge--secondary">{user.role}</span>
      </div>

      {success && (
        <div className="form-alert form-alert--success" role="status">
          {success}
        </div>
      )}

      {error && (
        <div className="form-alert form-alert--error" role="alert">
          {error}
        </div>
      )}

      <form className="form-stack" onSubmit={(e) => void handleSubmit(e)}>
        <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
          <label htmlFor="profile-email" className="field-label">
            Verified Google Email (Read-Only)
          </label>
          <input
            id="profile-email"
            type="email"
            className="brutal-input mono-metric"
            value={user.email}
            readOnly
            disabled
          />
        </div>

        <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
          <label htmlFor="profile-name" className="field-label">
            Full Name *
          </label>
          <input
            id="profile-name"
            type="text"
            className="brutal-input"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
          />
        </div>

        <div className="form-grid-2">
          <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
            <label htmlFor="profile-phone" className="field-label">
              PH Mobile Number *
            </label>
            <input
              id="profile-phone"
              type="tel"
              className="brutal-input mono-metric"
              required
              placeholder="+639171234567"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>

          <div className="field" style={{ paddingInlineStart: 0, borderInlineStart: 0 }}>
            <label htmlFor="profile-city" className="field-label">
              City *
            </label>
            <input
              id="profile-city"
              type="text"
              className="brutal-input"
              required
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
          </div>
        </div>

        <div>
          <button type="submit" className="brutal-btn brutal-btn--primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </form>
    </section>
  );
}

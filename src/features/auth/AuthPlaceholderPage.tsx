interface AuthPlaceholderPageProps {
  mode: 'signup' | 'signin';
}

export function AuthPlaceholderPage({ mode }: AuthPlaceholderPageProps) {
  const isSignup = mode === 'signup';
  return (
    <section className="brutal-card" aria-labelledby="auth-heading">
      <div className="brutal-card-header">
        <h1 id="auth-heading" className="page-title-lg">
          {isSignup ? 'Create Your DinkToGo Account' : 'Sign In to DinkToGo'}
        </h1>
        <span className="brutal-badge brutal-badge--primary">PHASE 3</span>
      </div>
      <p>
        {isSignup
          ? 'Google Identity Services one-time email verification and Player / Court Owner registration will be wired here in Phase 3.'
          : 'Returning-user Google Sign-In and session handling will be wired here in Phase 3.'}
      </p>
    </section>
  );
}

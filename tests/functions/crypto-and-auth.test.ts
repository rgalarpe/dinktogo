import { exportJWK, generateKeyPair, SignJWT, createLocalJWKSet } from 'jose';
import { describe, expect, it } from 'vitest';
import {
  buildClearCookie,
  buildSetCookie,
  parseCookies,
  signCookiePayload,
  verifyCookiePayload,
  type ExpirablePayload,
} from '../../functions/_lib/crypto';
import { verifyGoogleIdToken } from '../../functions/_lib/google';
import { assertCsrfAndOrigin } from '../../functions/_lib/http';

interface TestPayload extends ExpirablePayload {
  email: string;
  sub: string;
}

describe('functions/_lib/crypto', () => {
  const secret = 'test-signing-secret-at-least-32-chars-long-0123456789';

  it('signs and verifies a valid cookie payload', async () => {
    const now = 1_700_000_000;
    const signed = await signCookiePayload(
      { email: 'player@example.com', sub: 'google-sub-123' },
      secret,
      600,
      now,
    );

    const verified = await verifyCookiePayload<TestPayload>(signed, secret, now + 100);
    expect(verified).not.toBeNull();
    expect(verified?.email).toBe('player@example.com');
    expect(verified?.sub).toBe('google-sub-123');
    expect(verified?.exp).toBe(now + 600);
  });

  it('rejects tampered payloads and wrong secrets', async () => {
    const now = 1_700_000_000;
    const signed = await signCookiePayload({ email: 'a@b.com', sub: '1' }, secret, 600, now);
    const [payloadPart, sigPart] = signed.split('.');
    const tampered = `${payloadPart}x.${sigPart}`;

    expect(await verifyCookiePayload<TestPayload>(tampered, secret, now + 10)).toBeNull();
    expect(await verifyCookiePayload<TestPayload>(signed, 'wrong-secret', now + 10)).toBeNull();
  });

  it('rejects expired cookies', async () => {
    const now = 1_700_000_000;
    const signed = await signCookiePayload({ email: 'a@b.com', sub: '1' }, secret, 60, now);
    expect(await verifyCookiePayload<TestPayload>(signed, secret, now + 61)).toBeNull();
  });

  it('parses and formats HttpOnly Secure SameSite=Lax cookies', () => {
    const setCookie = buildSetCookie('verified_signup_email', 'abc.def', {
      path: '/api',
      maxAge: 600,
      secure: true,
    });
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Secure');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).toContain('Path=/api');
    expect(setCookie).toContain('Max-Age=600');

    const cleared = buildClearCookie('verified_signup_email', '/api', true);
    expect(cleared).toContain('Max-Age=0');

    const parsed = parseCookies('foo=bar; verified_signup_email=abc.def');
    expect(parsed.verified_signup_email).toBe('abc.def');
  });
});

describe('functions/_lib/http CSRF & Origin checks', () => {
  const env = { APP_ORIGIN: 'https://dinktogo.pages.dev' };

  it('allows GET requests without Origin or X-Requested-With', () => {
    const req = new Request('https://dinktogo.pages.dev/api/venues', { method: 'GET' });
    expect(assertCsrfAndOrigin(req, env)).toBeNull();
  });

  it('rejects POST without X-Requested-With: fetch', () => {
    const req = new Request('https://dinktogo.pages.dev/api/bookings', {
      method: 'POST',
      headers: { Origin: 'https://dinktogo.pages.dev' },
    });
    const res = assertCsrfAndOrigin(req, env);
    expect(res?.status).toBe(403);
  });

  it('rejects POST from a foreign Origin', () => {
    const req = new Request('https://dinktogo.pages.dev/api/bookings', {
      method: 'POST',
      headers: {
        Origin: 'https://evil.example',
        'X-Requested-With': 'fetch',
      },
    });
    const res = assertCsrfAndOrigin(req, env);
    expect(res?.status).toBe(403);
  });

  it('allows same-origin POST with X-Requested-With: fetch', () => {
    const req = new Request('https://dinktogo.pages.dev/api/bookings', {
      method: 'POST',
      headers: {
        Origin: 'https://dinktogo.pages.dev',
        'X-Requested-With': 'fetch',
      },
    });
    expect(assertCsrfAndOrigin(req, env)).toBeNull();
  });
});

describe('functions/_lib/google ID token verification (mocked JWKS)', () => {
  it('verifies a valid RS256 Google ID token against a mocked JWKS', async () => {
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const jwk = await exportJWK(publicKey);
    jwk.kid = 'test-key-1';
    jwk.alg = 'RS256';
    jwk.use = 'sig';

    const localJwks = createLocalJWKSet({ keys: [jwk] });
    const clientId = '12345.apps.googleusercontent.com';

    const token = await new SignJWT({
      email: 'Player@Example.com',
      email_verified: true,
      name: 'Juan Dela Cruz',
      nonce: 'nonce-abc',
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'test-key-1' })
      .setIssuer('https://accounts.google.com')
      .setAudience(clientId)
      .setSubject('google-uid-999')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(privateKey);

    const identity = await verifyGoogleIdToken(token, clientId, {
      jwks: localJwks,
      expectedNonce: 'nonce-abc',
    });

    expect(identity.sub).toBe('google-uid-999');
    expect(identity.email).toBe('player@example.com');
    expect(identity.name).toBe('Juan Dela Cruz');
  });

  it('rejects tokens when email_verified is false', async () => {
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const jwk = await exportJWK(publicKey);
    jwk.kid = 'test-key-2';
    const localJwks = createLocalJWKSet({ keys: [jwk] });
    const clientId = '12345.apps.googleusercontent.com';

    const token = await new SignJWT({
      email: 'unverified@example.com',
      email_verified: false,
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'test-key-2' })
      .setIssuer('accounts.google.com')
      .setAudience(clientId)
      .setSubject('google-uid-000')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(privateKey);

    await expect(verifyGoogleIdToken(token, clientId, { jwks: localJwks })).rejects.toThrow(
      /not verified/i,
    );
  });
});

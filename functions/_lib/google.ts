import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';

const GOOGLE_JWKS_URL = new URL('https://www.googleapis.com/oauth2/v3/certs');
const ALLOWED_ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];

let cachedJwks: JWTVerifyGetKey | null = null;

function getGoogleJwks(): JWTVerifyGetKey {
  if (!cachedJwks) {
    cachedJwks = createRemoteJWKSet(GOOGLE_JWKS_URL);
  }
  return cachedJwks;
}

export interface VerifiedGoogleIdentity {
  sub: string;
  email: string;
  name?: string;
}

export interface VerifyGoogleOptions {
  expectedNonce?: string;
  jwks?: JWTVerifyGetKey;
}

/**
 * Cryptographically verifies a Google Identity Services (GIS) ID token
 * against Google's JWKS. Checks signature, iss, aud, exp, email_verified,
 * and optional nonce.
 */
export async function verifyGoogleIdToken(
  idToken: string,
  googleClientId: string,
  options: VerifyGoogleOptions = {},
): Promise<VerifiedGoogleIdentity> {
  const jwks = options.jwks ?? getGoogleJwks();

  const { payload } = await jwtVerify(idToken, jwks, {
    issuer: ALLOWED_ISSUERS,
    audience: googleClientId,
  });

  if (payload.email_verified !== true) {
    throw new Error('Google email address is not verified.');
  }

  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const sub = typeof payload.sub === 'string' ? payload.sub.trim() : '';

  if (!email || !sub) {
    throw new Error('Google ID token is missing required subject or email claims.');
  }

  if (options.expectedNonce && payload.nonce !== options.expectedNonce) {
    throw new Error('Google ID token nonce mismatch.');
  }

  return {
    sub,
    email,
    name: typeof payload.name === 'string' ? payload.name.trim() : undefined,
  };
}

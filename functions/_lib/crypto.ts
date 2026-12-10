const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(input: string): Uint8Array<ArrayBuffer> {
  const padded =
    input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

export interface ExpirablePayload {
  iat: number;
  exp: number;
}

/**
 * Signs a JSON payload as `base64url(payload).base64url(HMAC-SHA256(payload))`.
 */
export async function signCookiePayload<T extends object>(
  payload: T,
  secret: string,
  ttlSeconds: number,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<string> {
  const fullPayload = {
    ...payload,
    iat: nowSeconds,
    exp: nowSeconds + ttlSeconds,
  };
  const encodedPayload = toBase64Url(encoder.encode(JSON.stringify(fullPayload)));
  const key = await importHmacKey(secret);
  const signatureBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(encodedPayload));
  const encodedSignature = toBase64Url(new Uint8Array(signatureBuffer));
  return `${encodedPayload}.${encodedSignature}`;
}

/**
 * Verifies signature and expiration of a signed cookie value.
 * Returns null if malformed, tampered, or expired.
 */
export async function verifyCookiePayload<T extends ExpirablePayload>(
  cookieValue: string | undefined,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<T | null> {
  if (!cookieValue) {
    return null;
  }

  const parts = cookieValue.split('.');
  if (parts.length !== 2) {
    return null;
  }

  const [encodedPayload, encodedSignature] = parts;
  if (!encodedPayload || !encodedSignature) {
    return null;
  }

  try {
    const key = await importHmacKey(secret);
    const sigBytes = fromBase64Url(encodedSignature);
    const isValid = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes,
      encoder.encode(encodedPayload),
    );
    if (!isValid) {
      return null;
    }

    const parsed = JSON.parse(decoder.decode(fromBase64Url(encodedPayload))) as T;
    if (typeof parsed.exp !== 'number' || parsed.exp <= nowSeconds) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  if (!cookieHeader) {
    return {};
  }
  const cookies: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) {
      continue;
    }
    const name = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (name) {
      cookies[name] = value;
    }
  }
  return cookies;
}

export interface CookieOptions {
  path?: string;
  maxAge?: number;
  secure?: boolean;
  sameSite?: 'Lax' | 'Strict' | 'None';
}

export function buildSetCookie(name: string, value: string, options: CookieOptions = {}): string {
  const parts = [
    `${name}=${value}`,
    'HttpOnly',
    `SameSite=${options.sameSite ?? 'Lax'}`,
    `Path=${options.path ?? '/'}`,
  ];

  if (options.secure !== false) {
    parts.push('Secure');
  }
  if (typeof options.maxAge === 'number') {
    parts.push(`Max-Age=${options.maxAge}`);
  }
  return parts.join('; ');
}

export function buildClearCookie(name: string, path = '/', secure = true): string {
  return buildSetCookie(name, '', { path, maxAge: 0, secure });
}

export function isHttpsRequest(request: Request): boolean {
  return new URL(request.url).protocol === 'https:';
}

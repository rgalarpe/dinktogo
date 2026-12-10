import type { PagesEnv } from './env';

interface CachedOAuthToken {
  accessToken: string;
  expiresAtMs: number;
}

// Cached in isolate memory until 60s before expiry (no external KV/Redis needed)
const tokenCache = new Map<string, CachedOAuthToken>();
const RETRY_DELAYS_MS = [400, 1200];

export class OrdsError extends Error {
  readonly status: number;
  readonly code: string;
  readonly body: unknown;

  constructor(status: number, code: string, message: string, body?: unknown) {
    super(message);
    this.name = 'OrdsError';
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

function normalizeBaseUrl(url: string): string {
  return url.replace(/\/+$/g, '');
}

async function getOrdsAccessToken(
  env: Pick<PagesEnv, 'ORDS_BASE_URL' | 'ORDS_CLIENT_ID' | 'ORDS_CLIENT_SECRET'>,
  forceRefresh = false,
): Promise<string> {
  const baseUrl = normalizeBaseUrl(env.ORDS_BASE_URL);
  const cacheKey = `${baseUrl}::${env.ORDS_CLIENT_ID}`;
  const now = Date.now();

  if (!forceRefresh) {
    const cached = tokenCache.get(cacheKey);
    if (cached && cached.expiresAtMs > now + 60_000) {
      return cached.accessToken;
    }
  }

  const credentials = btoa(`${env.ORDS_CLIENT_ID}:${env.ORDS_CLIENT_SECRET}`);
  const tokenUrl = `${baseUrl}/oauth/token`;

  let lastError: unknown;
  for (let attempt = 1; attempt <= RETRY_DELAYS_MS.length + 1; attempt += 1) {
    try {
      const response = await fetch(tokenUrl, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${credentials}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: 'grant_type=client_credentials',
      });

      if (response.ok) {
        const data = (await response.json()) as { access_token?: string; expires_in?: number };
        if (!data.access_token) {
          throw new OrdsError(
            502,
            'ORDS_TOKEN_INVALID',
            'ORDS token response missing access_token.',
          );
        }
        const ttlMs = (data.expires_in ?? 3600) * 1000;
        tokenCache.set(cacheKey, {
          accessToken: data.access_token,
          expiresAtMs: Date.now() + ttlMs,
        });
        return data.access_token;
      }

      if (isTransientStatus(response.status) && attempt <= RETRY_DELAYS_MS.length) {
        await sleep(RETRY_DELAYS_MS[attempt - 1] ?? 1000);
        continue;
      }

      throw new OrdsError(
        response.status >= 500 ? 503 : 502,
        'ORDS_AUTH_FAILED',
        'Database authentication failed.',
      );
    } catch (err) {
      if (err instanceof OrdsError) {
        throw err;
      }
      lastError = err;
      if (attempt <= RETRY_DELAYS_MS.length) {
        await sleep(RETRY_DELAYS_MS[attempt - 1] ?? 1000);
        continue;
      }
    }
  }

  throw lastError instanceof Error
    ? new OrdsError(503, 'DB_WAKING_UP', 'Database is waking up. Please try again shortly.')
    : new OrdsError(503, 'DB_UNAVAILABLE', 'Could not reach database.');
}

export interface OrdsRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  query?: Record<string, string | number | undefined>;
  body?: unknown;
  idempotent?: boolean;
}

export interface OrdsResult<T> {
  status: number;
  data: T;
}

/**
 * Calls a custom ORDS PL/SQL handler under `${ORDS_BASE_URL}/api/v1/${path}`.
 * Retries up to 3 times with backoff on transient cold-ADB 5xx/network failures
 * when the call is idempotent.
 */
export async function ordsRequest<T>(
  env: Pick<PagesEnv, 'ORDS_BASE_URL' | 'ORDS_CLIENT_ID' | 'ORDS_CLIENT_SECRET'>,
  path: string,
  options: OrdsRequestOptions = {},
): Promise<OrdsResult<T>> {
  const method = options.method ?? 'GET';
  const canRetry = options.idempotent ?? method === 'GET';
  const maxAttempts = canRetry ? RETRY_DELAYS_MS.length + 1 : 1;

  const baseUrl = normalizeBaseUrl(env.ORDS_BASE_URL);
  const cleanPath = path.replace(/^\/+/g, '');
  const url = new URL(`${baseUrl}/api/v1/${cleanPath}`);

  if (options.query) {
    for (const [key, val] of Object.entries(options.query)) {
      if (val !== undefined && val !== '') {
        url.searchParams.set(key, String(val));
      }
    }
  }

  let refreshedToken = false;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const token = await getOrdsAccessToken(env, refreshedToken);
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    };
    let serializedBody: string | undefined;
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      serializedBody = JSON.stringify(options.body);
    }

    try {
      const response = await fetch(url.toString(), {
        method,
        headers,
        body: serializedBody,
      });

      // Handle expired/revoked OAuth token once
      if (response.status === 401 && !refreshedToken) {
        refreshedToken = true;
        tokenCache.clear();
        continue;
      }

      if (canRetry && isTransientStatus(response.status) && attempt < maxAttempts) {
        await sleep(RETRY_DELAYS_MS[attempt - 1] ?? 1000);
        continue;
      }

      const text = await response.text();
      let parsed: unknown = null;
      if (text.length > 0) {
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = text;
        }
      }

      if (!response.ok) {
        const errBody = parsed as { error?: { code?: string; message?: string } } | null;
        throw new OrdsError(
          response.status,
          errBody?.error?.code ?? 'ORDS_ERROR',
          errBody?.error?.message ?? 'Database request failed.',
          parsed,
        );
      }

      return {
        status: response.status,
        data: parsed as T,
      };
    } catch (err) {
      if (err instanceof OrdsError) {
        throw err;
      }
      if (canRetry && attempt < maxAttempts) {
        await sleep(RETRY_DELAYS_MS[attempt - 1] ?? 1000);
        continue;
      }
      throw new OrdsError(503, 'DB_WAKING_UP', 'Database is waking up. Please try again shortly.');
    }
  }

  throw new OrdsError(503, 'DB_WAKING_UP', 'Database is waking up. Please try again shortly.');
}

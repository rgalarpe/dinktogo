import type { ErrorEnvelope } from '@shared/types/api';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fieldErrors?: Record<string, string[]>;

  constructor(
    status: number,
    code: string,
    message: string,
    fieldErrors?: Record<string, string[]>,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

export interface ApiFetchOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  idempotent?: boolean;
  onWakingDb?: (attempt: number) => void;
}

const RETRY_DELAYS_MS = [600, 1800];

function isRetryableStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(resolve, ms);
    if (signal) {
      signal.addEventListener(
        'abort',
        () => {
          window.clearTimeout(timer);
          reject(new DOMException('Aborted', 'AbortError'));
        },
        { once: true },
      );
    }
  });
}

export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const method = options.method ?? 'GET';
  const isMutating = method !== 'GET';
  const canRetry = options.idempotent ?? method === 'GET';
  const maxAttempts = canRetry ? RETRY_DELAYS_MS.length + 1 : 1;

  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...options.headers,
  };

  if (isMutating) {
    headers['X-Requested-With'] = 'fetch';
  }

  let body: string | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }

  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await fetch(path, {
        method,
        headers,
        body,
        credentials: 'same-origin',
        signal: options.signal,
      });

      if (response.ok) {
        if (response.status === 204) {
          return undefined as T;
        }
        return (await response.json()) as T;
      }

      if (canRetry && isRetryableStatus(response.status) && attempt < maxAttempts) {
        options.onWakingDb?.(attempt);
        const delay = RETRY_DELAYS_MS[attempt - 1] ?? 1500;
        await sleep(delay, options.signal);
        continue;
      }

      let envelope: ErrorEnvelope | null = null;
      try {
        envelope = (await response.json()) as ErrorEnvelope;
      } catch {
        envelope = null;
      }

      throw new ApiError(
        response.status,
        envelope?.error?.code ?? 'HTTP_ERROR',
        envelope?.error?.message ?? `Request failed with status ${response.status}`,
        envelope?.error?.fieldErrors,
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      if (err instanceof ApiError) {
        throw err;
      }
      lastError = err;
      if (canRetry && attempt < maxAttempts) {
        options.onWakingDb?.(attempt);
        const delay = RETRY_DELAYS_MS[attempt - 1] ?? 1500;
        await sleep(delay, options.signal);
        continue;
      }
      throw new ApiError(
        0,
        'NETWORK_ERROR',
        'Could not reach DinkToGo. Please check your connection and try again.',
      );
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new ApiError(0, 'UNKNOWN_ERROR', 'Unexpected error while contacting server.');
}

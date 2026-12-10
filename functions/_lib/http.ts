import type { ErrorEnvelope } from '../../shared/types/api';
import type { ZodSchema } from 'zod';
import type { PagesEnv } from './env';

export function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders?: Record<string, string | string[]>,
): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });

  if (extraHeaders) {
    for (const [key, value] of Object.entries(extraHeaders)) {
      if (Array.isArray(value)) {
        for (const item of value) {
          headers.append(key, item);
        }
      } else {
        headers.set(key, value);
      }
    }
  }

  return new Response(JSON.stringify(data), { status, headers });
}

export function errorResponse(
  status: number,
  code: string,
  message: string,
  fieldErrors?: Record<string, string[]>,
): Response {
  const payload: ErrorEnvelope = {
    error: {
      code,
      message,
      ...(fieldErrors ? { fieldErrors } : {}),
    },
  };
  return jsonResponse(payload, status);
}

export async function parseJsonBody<T>(
  request: Request,
  schema: ZodSchema<T>,
): Promise<{ ok: true; data: T } | { ok: false; response: Response }> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return {
      ok: false,
      response: errorResponse(400, 'INVALID_JSON', 'Request body must be valid JSON.'),
    };
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const path = issue.path.length > 0 ? issue.path.join('.') : '_root';
      const existing = fieldErrors[path] ?? [];
      existing.push(issue.message);
      fieldErrors[path] = existing;
    }

    return {
      ok: false,
      response: errorResponse(
        400,
        'VALIDATION_ERROR',
        'Please check the highlighted fields and try again.',
        fieldErrors,
      ),
    };
  }

  return { ok: true, data: parsed.data };
}

/**
 * CSRF defense for all mutating endpoints (POST/PUT/PATCH/DELETE):
 * 1. Requires `X-Requested-With: fetch` custom header.
 * 2. Requires `Origin` header to match the configured APP_ORIGIN (or same-origin request URL).
 */
export function assertCsrfAndOrigin(
  request: Request,
  env: Pick<PagesEnv, 'APP_ORIGIN'>,
): Response | null {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return null;
  }

  const xRequestedWith = request.headers.get('X-Requested-With');
  if (xRequestedWith !== 'fetch') {
    return errorResponse(403, 'CSRF_HEADER_REQUIRED', 'Missing required security header.');
  }

  const origin = request.headers.get('Origin');
  const expectedOrigin = new URL(env.APP_ORIGIN).origin;
  const requestOrigin = new URL(request.url).origin;

  if (!origin || (origin !== expectedOrigin && origin !== requestOrigin)) {
    return errorResponse(403, 'ORIGIN_MISMATCH', 'Cross-origin mutation request rejected.');
  }

  return null;
}

/**
 * Oracle `NVL(JSON_ARRAYAGG(...), JSON_ARRAY())` inside `JSON_OBJECT` can serialize
 * the nested array as a JSON string. Safely normalize to a real JS array.
 */
export function ensureJsonArray<T>(value: unknown): T[] {
  if (Array.isArray(value)) {
    return value as T[];
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    try {
      const parsed: unknown = JSON.parse(value);
      if (Array.isArray(parsed)) {
        return parsed as T[];
      }
    } catch {
      return [];
    }
  }
  return [];
}

import { updateProfileSchema } from '../../shared/schemas/owner';
import type { AuthUser } from '../../shared/types/api';
import { readSessionCookie, requireAuth, SESSION_COOKIE_NAME } from '../_lib/auth-guard';
import { buildClearCookie, isHttpsRequest } from '../_lib/crypto';
import { assertPagesEnv, type PagesEnv } from '../_lib/env';
import { assertCsrfAndOrigin, errorResponse, jsonResponse, parseJsonBody } from '../_lib/http';
import { OrdsError, ordsRequest } from '../_lib/ords';

export const onRequestGet: PagesFunction<PagesEnv> = async (context) => {
  const env = assertPagesEnv(context.env);
  const session = await readSessionCookie(context.request, env.COOKIE_SIGNING_SECRET);

  if (!session) {
    return jsonResponse({ user: null }, 200);
  }

  try {
    const { data: user } = await ordsRequest<AuthUser>(env, `users/${session.uid}`, {
      method: 'GET',
      idempotent: true,
    });
    return jsonResponse({ user }, 200);
  } catch (err) {
    if (err instanceof OrdsError && err.status === 404) {
      const clearCookie = buildClearCookie(
        SESSION_COOKIE_NAME,
        '/',
        isHttpsRequest(context.request),
      );
      return jsonResponse({ user: null }, 200, { 'Set-Cookie': clearCookie });
    }
    if (err instanceof OrdsError && err.status === 503) {
      return errorResponse(
        503,
        'DB_WAKING_UP',
        'Our database is waking up. Retrying automatically…',
      );
    }
    return jsonResponse({ user: null }, 200);
  }
};

export const onRequestPut: PagesFunction<PagesEnv> = async (context) => {
  const env = assertPagesEnv(context.env);
  const csrfError = assertCsrfAndOrigin(context.request, env);
  if (csrfError) {
    return csrfError;
  }

  const auth = await requireAuth(context.request, env, {
    allowedRoles: ['USER', 'OWNER', 'ADMIN'],
    requireActiveStatus: false,
    recheckDbStatus: true,
  });
  if (!auth.ok) {
    return auth.response;
  }

  const parsed = await parseJsonBody(context.request, updateProfileSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  try {
    const { data: user } = await ordsRequest<AuthUser>(env, 'users/me', {
      method: 'PUT',
      body: {
        userId: auth.user.id,
        fullName: parsed.data.fullName,
        phone: parsed.data.phone,
        city: parsed.data.city,
      },
      idempotent: true,
    });
    return jsonResponse({ user }, 200);
  } catch (err) {
    if (err instanceof OrdsError) {
      return errorResponse(err.status >= 400 ? err.status : 500, err.code, err.message);
    }
    return errorResponse(500, 'PROFILE_UPDATE_FAILED', 'Could not update profile.');
  }
};

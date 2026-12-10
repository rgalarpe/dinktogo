import { googleCredentialSchema } from '../../../shared/schemas/auth';
import type { AuthUser } from '../../../shared/types/api';
import { SESSION_COOKIE_NAME } from '../../_lib/auth-guard';
import { buildSetCookie, isHttpsRequest, signCookiePayload } from '../../_lib/crypto';
import { assertPagesEnv, type PagesEnv } from '../../_lib/env';
import { verifyGoogleIdToken } from '../../_lib/google';
import { assertCsrfAndOrigin, errorResponse, jsonResponse, parseJsonBody } from '../../_lib/http';
import { OrdsError, ordsRequest } from '../../_lib/ords';

const SESSION_TTL_SECONDS = 8 * 60 * 60; // 8 hours

/**
 * Isolated returning-user Google Sign-In module (Section 4.4).
 * Kept in `functions/api/auth/` so it can be replaced independently if desired.
 */
export const onRequestPost: PagesFunction<PagesEnv> = async (context) => {
  const env = assertPagesEnv(context.env);
  const csrfError = assertCsrfAndOrigin(context.request, env);
  if (csrfError) {
    return csrfError;
  }

  const parsed = await parseJsonBody(context.request, googleCredentialSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  let identity: { sub: string; email: string };
  try {
    identity = await verifyGoogleIdToken(parsed.data.credential, env.GOOGLE_CLIENT_ID, {
      expectedNonce: parsed.data.nonce,
    });
  } catch {
    return errorResponse(
      401,
      'GOOGLE_TOKEN_INVALID',
      'Could not verify your Google sign-in. Please try again.',
    );
  }

  try {
    const { data: user } = await ordsRequest<AuthUser>(env, 'users/login-lookup', {
      method: 'POST',
      body: { googleSub: identity.sub, email: identity.email },
      idempotent: true,
    });

    if (user.status === 'REJECTED' || user.status === 'SUSPENDED') {
      return errorResponse(
        403,
        `ACCOUNT_${user.status}`,
        user.status === 'SUSPENDED'
          ? 'Your account has been suspended. Please contact DinkToGo support.'
          : 'Your registration was not approved. Please contact DinkToGo support.',
      );
    }

    const sessionToken = await signCookiePayload(
      { uid: user.id, role: user.role },
      env.COOKIE_SIGNING_SECRET,
      SESSION_TTL_SECONDS,
    );

    const setCookie = buildSetCookie(SESSION_COOKIE_NAME, sessionToken, {
      path: '/',
      maxAge: SESSION_TTL_SECONDS,
      secure: isHttpsRequest(context.request),
      sameSite: 'Lax',
    });

    return jsonResponse({ user }, 200, { 'Set-Cookie': setCookie });
  } catch (err) {
    if (err instanceof OrdsError) {
      if (err.status === 404) {
        return errorResponse(
          404,
          'USER_NOT_FOUND',
          'No DinkToGo account found for this Google email. Please sign up first.',
        );
      }
      if (err.status === 503) {
        return errorResponse(
          503,
          'DB_WAKING_UP',
          'Our database is waking up. Please wait a moment and try again.',
        );
      }
      return errorResponse(err.status >= 400 ? err.status : 500, err.code, err.message);
    }
    return errorResponse(500, 'LOGIN_FAILED', 'Could not sign in right now. Please try again.');
  }
};

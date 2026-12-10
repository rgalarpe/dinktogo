import { signupSchema } from '../../shared/schemas/auth';
import type { AuthUser } from '../../shared/types/api';
import {
  SESSION_COOKIE_NAME,
  SIGNUP_COOKIE_NAME,
  type VerifiedSignupPayload,
} from '../_lib/auth-guard';
import {
  buildClearCookie,
  buildSetCookie,
  isHttpsRequest,
  parseCookies,
  signCookiePayload,
  verifyCookiePayload,
} from '../_lib/crypto';
import { assertPagesEnv, type PagesEnv } from '../_lib/env';
import { assertCsrfAndOrigin, errorResponse, jsonResponse, parseJsonBody } from '../_lib/http';
import { OrdsError, ordsRequest } from '../_lib/ords';

const SESSION_TTL_SECONDS = 8 * 60 * 60; // 8 hours

export const onRequestPost: PagesFunction<PagesEnv> = async (context) => {
  const env = assertPagesEnv(context.env);
  const csrfError = assertCsrfAndOrigin(context.request, env);
  if (csrfError) {
    return csrfError;
  }

  // Email ALWAYS comes from the signed HttpOnly cookie, never from the request body
  const cookies = parseCookies(context.request.headers.get('Cookie'));
  const verified = await verifyCookiePayload<VerifiedSignupPayload>(
    cookies[SIGNUP_COOKIE_NAME],
    env.COOKIE_SIGNING_SECRET,
  );

  if (!verified || !verified.email || !verified.sub) {
    return errorResponse(
      401,
      'SIGNUP_EMAIL_UNVERIFIED',
      'Your Google verification expired or is missing. Please click Continue with Google again.',
    );
  }

  const parsed = await parseJsonBody(context.request, signupSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const input = parsed.data;
  const ordsPayload =
    input.role === 'OWNER'
      ? {
          googleSub: verified.sub,
          email: verified.email,
          fullName: input.fullName,
          phone: input.phone,
          city: input.city,
          role: 'OWNER',
          businessName: input.businessName,
          venueAddress: input.venueAddress,
          contactNumber: input.contactNumber,
          declaredCourtCount: input.declaredCourtCount,
        }
      : {
          googleSub: verified.sub,
          email: verified.email,
          fullName: input.fullName,
          phone: input.phone,
          city: input.city,
          role: 'USER',
        };

  try {
    const { data: createdUser } = await ordsRequest<AuthUser>(env, 'users/signup', {
      method: 'POST',
      body: ordsPayload,
      idempotent: false,
    });

    const secure = isHttpsRequest(context.request);
    const clearSignupCookie = buildClearCookie(SIGNUP_COOKIE_NAME, '/api', secure);

    const sessionToken = await signCookiePayload(
      { uid: createdUser.id, role: createdUser.role },
      env.COOKIE_SIGNING_SECRET,
      SESSION_TTL_SECONDS,
    );
    const setSessionCookie = buildSetCookie(SESSION_COOKIE_NAME, sessionToken, {
      path: '/',
      maxAge: SESSION_TTL_SECONDS,
      secure,
      sameSite: 'Lax',
    });

    return jsonResponse({ user: createdUser }, 201, {
      'Set-Cookie': [clearSignupCookie, setSessionCookie],
    });
  } catch (err) {
    if (err instanceof OrdsError) {
      if (err.status === 409) {
        return errorResponse(
          409,
          'USER_EXISTS',
          'An account with this Google email already exists. Please sign in instead.',
        );
      }
      if (err.status === 503) {
        return errorResponse(
          503,
          'DB_WAKING_UP',
          'Our database is waking up. Please wait a moment and submit again.',
        );
      }
      return errorResponse(err.status >= 400 ? err.status : 500, err.code, err.message);
    }
    return errorResponse(500, 'SIGNUP_FAILED', 'Could not complete signup. Please try again.');
  }
};

import { demoOwnerLoginSchema } from '../../../shared/schemas/auth';
import type { AuthUser } from '../../../shared/types/api';
import { SESSION_COOKIE_NAME } from '../../_lib/auth-guard';
import { buildSetCookie, isHttpsRequest, signCookiePayload } from '../../_lib/crypto';
import { assertPagesEnv, type PagesEnv } from '../../_lib/env';
import { assertCsrfAndOrigin, errorResponse, jsonResponse, parseJsonBody } from '../../_lib/http';
import { OrdsError, ordsRequest } from '../../_lib/ords';

const SESSION_TTL_SECONDS = 8 * 60 * 60; // 8 hours

/**
 * Email-only login strictly restricted to seeded dummy court owner profiles
 * (`google_sub LIKE 'demo-owner-sub-%'` in PICKLE_DEV).
 * Newly registered court owners always require Google OAuth verification & sign-in.
 */
export const onRequestPost: PagesFunction<PagesEnv> = async (context) => {
  const env = assertPagesEnv(context.env);
  const csrfError = assertCsrfAndOrigin(context.request, env);
  if (csrfError) {
    return csrfError;
  }

  const parsed = await parseJsonBody(context.request, demoOwnerLoginSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  try {
    const { data: user } = await ordsRequest<AuthUser>(env, 'users/demo-owner-login', {
      method: 'POST',
      body: { email: parsed.data.email.toLowerCase() },
      idempotent: true,
    });

    if (user.status === 'REJECTED' || user.status === 'SUSPENDED') {
      return errorResponse(403, `ACCOUNT_${user.status}`, 'This owner account is not active.');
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
      return errorResponse(err.status >= 400 ? err.status : 500, err.code, err.message);
    }
    return errorResponse(500, 'DEMO_LOGIN_FAILED', 'Could not sign in as demo court owner.');
  }
};

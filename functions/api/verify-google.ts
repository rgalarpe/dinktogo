import { googleCredentialSchema } from '../../shared/schemas/auth';
import { SIGNUP_COOKIE_NAME } from '../_lib/auth-guard';
import { buildSetCookie, isHttpsRequest, signCookiePayload } from '../_lib/crypto';
import { assertPagesEnv, type PagesEnv } from '../_lib/env';
import { verifyGoogleIdToken } from '../_lib/google';
import { assertCsrfAndOrigin, errorResponse, jsonResponse, parseJsonBody } from '../_lib/http';

const SIGNUP_COOKIE_TTL_SECONDS = 600; // 10 minutes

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

  try {
    const identity = await verifyGoogleIdToken(parsed.data.credential, env.GOOGLE_CLIENT_ID, {
      expectedNonce: parsed.data.nonce,
    });

    const signedValue = await signCookiePayload(
      { email: identity.email, sub: identity.sub },
      env.COOKIE_SIGNING_SECRET,
      SIGNUP_COOKIE_TTL_SECONDS,
    );

    const setCookie = buildSetCookie(SIGNUP_COOKIE_NAME, signedValue, {
      path: '/api',
      maxAge: SIGNUP_COOKIE_TTL_SECONDS,
      secure: isHttpsRequest(context.request),
      sameSite: 'Lax',
    });

    return jsonResponse(
      {
        email: identity.email,
        suggestedName: identity.name ?? '',
      },
      200,
      { 'Set-Cookie': setCookie },
    );
  } catch {
    return errorResponse(
      401,
      'GOOGLE_TOKEN_INVALID',
      'Could not verify your Google account. Please tap Continue with Google again.',
    );
  }
};

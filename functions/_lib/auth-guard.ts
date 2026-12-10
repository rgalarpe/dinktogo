import type { AuthUser, UserRole } from '../../shared/types/api';
import { parseCookies, verifyCookiePayload, type ExpirablePayload } from './crypto';
import type { PagesEnv } from './env';
import { errorResponse } from './http';
import { OrdsError, ordsRequest } from './ords';

export const SESSION_COOKIE_NAME = 'dinktogo_session';
export const SIGNUP_COOKIE_NAME = 'verified_signup_email';

export interface SessionPayload extends ExpirablePayload {
  uid: number;
  role: UserRole;
}

export interface VerifiedSignupPayload extends ExpirablePayload {
  email: string;
  sub: string;
}

export async function readSessionCookie(
  request: Request,
  secret: string,
): Promise<SessionPayload | null> {
  const cookies = parseCookies(request.headers.get('Cookie'));
  const session = await verifyCookiePayload<SessionPayload>(cookies[SESSION_COOKIE_NAME], secret);
  if (!session || typeof session.uid !== 'number') {
    return null;
  }
  return session;
}

export interface AuthGuardOptions {
  allowedRoles?: readonly UserRole[];
  requireActiveStatus?: boolean;
  recheckDbStatus?: boolean;
}

/**
 * Verifies the user's session cookie, enforces allowed roles server-side,
 * and re-checks the user's live status in Oracle ADB on mutating/sensitive calls
 * so suspended or rejected accounts are cut off immediately.
 */
export async function requireAuth(
  request: Request,
  env: PagesEnv,
  options: AuthGuardOptions = {},
): Promise<{ ok: true; user: AuthUser } | { ok: false; response: Response }> {
  const session = await readSessionCookie(request, env.COOKIE_SIGNING_SECRET);
  if (!session) {
    return {
      ok: false,
      response: errorResponse(401, 'UNAUTHORIZED', 'Please sign in to continue.'),
    };
  }

  if (options.allowedRoles && !options.allowedRoles.includes(session.role)) {
    return {
      ok: false,
      response: errorResponse(403, 'FORBIDDEN', 'You do not have permission for this action.'),
    };
  }

  const shouldRecheck = options.recheckDbStatus ?? true;
  if (!shouldRecheck) {
    return {
      ok: true,
      user: {
        id: session.uid,
        email: '',
        fullName: '',
        phone: '',
        city: 'Cagayan de Oro',
        role: session.role,
        status: 'ACTIVE',
      },
    };
  }

  try {
    const { data: user } = await ordsRequest<AuthUser>(env, `users/${session.uid}`, {
      method: 'GET',
      idempotent: true,
    });

    if (options.allowedRoles && !options.allowedRoles.includes(user.role)) {
      return {
        ok: false,
        response: errorResponse(403, 'FORBIDDEN', 'You do not have permission for this action.'),
      };
    }

    const requireActive = options.requireActiveStatus ?? true;
    if (requireActive && user.status !== 'ACTIVE') {
      const message =
        user.status === 'PENDING_APPROVAL'
          ? 'Your court owner account is awaiting admin approval.'
          : 'Your account is not active. Please contact support.';
      return {
        ok: false,
        response: errorResponse(403, `ACCOUNT_${user.status}`, message),
      };
    }

    return { ok: true, user };
  } catch (err) {
    if (err instanceof OrdsError && err.status === 404) {
      return {
        ok: false,
        response: errorResponse(401, 'UNAUTHORIZED', 'Session is no longer valid. Please sign in.'),
      };
    }
    return {
      ok: false,
      response: errorResponse(
        503,
        'DB_WAKING_UP',
        'Our database is waking up. Please try again in a moment.',
      ),
    };
  }
}

/**
 * Hard rule (Section 7): Owner endpoints strictly require role === 'OWNER' and ACTIVE status.
 * Admin tokens are explicitly rejected.
 */
export async function requireOwner(request: Request, env: PagesEnv) {
  return requireAuth(request, env, {
    allowedRoles: ['OWNER'],
    requireActiveStatus: true,
    recheckDbStatus: true,
  });
}

export async function requireAdmin(request: Request, env: PagesEnv) {
  return requireAuth(request, env, {
    allowedRoles: ['ADMIN'],
    requireActiveStatus: true,
    recheckDbStatus: true,
  });
}

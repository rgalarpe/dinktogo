import { SESSION_COOKIE_NAME } from '../../_lib/auth-guard';
import { buildClearCookie, isHttpsRequest } from '../../_lib/crypto';
import { assertPagesEnv, type PagesEnv } from '../../_lib/env';
import { assertCsrfAndOrigin, jsonResponse } from '../../_lib/http';

export const onRequestPost: PagesFunction<PagesEnv> = async (context) => {
  const env = assertPagesEnv(context.env);
  const csrfError = assertCsrfAndOrigin(context.request, env);
  if (csrfError) {
    return csrfError;
  }

  const clearCookie = buildClearCookie(SESSION_COOKIE_NAME, '/', isHttpsRequest(context.request));
  return jsonResponse({ ok: true }, 200, {
    'Set-Cookie': clearCookie,
    'Clear-Site-Data': '"cookies", "storage"',
  });
};

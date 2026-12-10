import { updateCourtSchema } from '../../../../shared/schemas/owner';
import { requireOwner } from '../../../_lib/auth-guard';
import { assertPagesEnv, type PagesEnv } from '../../../_lib/env';
import {
  assertCsrfAndOrigin,
  errorResponse,
  jsonResponse,
  parseJsonBody,
} from '../../../_lib/http';
import { OrdsError, ordsRequest } from '../../../_lib/ords';

export const onRequestPut: PagesFunction<PagesEnv> = async (context) => {
  const env = assertPagesEnv(context.env);
  const csrfError = assertCsrfAndOrigin(context.request, env);
  if (csrfError) {
    return csrfError;
  }

  const auth = await requireOwner(context.request, env);
  if (!auth.ok) {
    return auth.response;
  }

  const courtId = Number(context.params.id);
  if (!Number.isInteger(courtId) || courtId <= 0) {
    return errorResponse(400, 'INVALID_COURT_ID', 'Invalid court ID.');
  }

  const parsed = await parseJsonBody(context.request, updateCourtSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  try {
    const { data } = await ordsRequest<{ ok: boolean; courtId: number }>(
      env,
      `owner/courts/${courtId}`,
      {
        method: 'PUT',
        body: {
          ownerId: auth.user.id,
          ...parsed.data,
        },
        idempotent: true,
      },
    );
    return jsonResponse(data, 200);
  } catch (err) {
    if (err instanceof OrdsError) {
      return errorResponse(err.status >= 400 ? err.status : 500, err.code, err.message);
    }
    return errorResponse(500, 'COURT_UPDATE_FAILED', 'Could not update court.');
  }
};

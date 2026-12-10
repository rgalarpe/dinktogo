import { createCourtSchema } from '../../../../../shared/schemas/owner';
import { requireOwner } from '../../../../_lib/auth-guard';
import { assertPagesEnv, type PagesEnv } from '../../../../_lib/env';
import {
  assertCsrfAndOrigin,
  errorResponse,
  jsonResponse,
  parseJsonBody,
} from '../../../../_lib/http';
import { OrdsError, ordsRequest } from '../../../../_lib/ords';

export const onRequestPost: PagesFunction<PagesEnv> = async (context) => {
  const env = assertPagesEnv(context.env);
  const csrfError = assertCsrfAndOrigin(context.request, env);
  if (csrfError) {
    return csrfError;
  }

  const auth = await requireOwner(context.request, env);
  if (!auth.ok) {
    return auth.response;
  }

  const venueId = Number(context.params.id);
  if (!Number.isInteger(venueId) || venueId <= 0) {
    return errorResponse(400, 'INVALID_VENUE_ID', 'Invalid venue ID.');
  }

  const parsed = await parseJsonBody(context.request, createCourtSchema.omit({ venueId: true }));
  if (!parsed.ok) {
    return parsed.response;
  }

  try {
    const { data } = await ordsRequest<{ ok: boolean; courtId: number }>(
      env,
      `owner/venues/${venueId}/courts`,
      {
        method: 'POST',
        body: {
          ownerId: auth.user.id,
          ...parsed.data,
        },
        idempotent: false,
      },
    );
    return jsonResponse(data, 201);
  } catch (err) {
    if (err instanceof OrdsError) {
      return errorResponse(err.status >= 400 ? err.status : 500, err.code, err.message);
    }
    return errorResponse(500, 'COURT_CREATE_FAILED', 'Could not add court.');
  }
};

import { walkInSchema } from '../../../shared/schemas/owner';
import { requireOwner } from '../../_lib/auth-guard';
import { assertPagesEnv, type PagesEnv } from '../../_lib/env';
import { assertCsrfAndOrigin, errorResponse, jsonResponse, parseJsonBody } from '../../_lib/http';
import { OrdsError, ordsRequest } from '../../_lib/ords';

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

  const parsed = await parseJsonBody(context.request, walkInSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const idempotencyKey =
    context.request.headers.get('Idempotency-Key')?.trim() ||
    `walkin-${auth.user.id}-${crypto.randomUUID()}`;

  try {
    const { status, data } = await ordsRequest<{
      bookingId: number;
      status: string;
      totalPhp: number;
    }>(env, 'bookings', {
      method: 'POST',
      body: {
        courtId: parsed.data.courtId,
        source: 'WALK_IN',
        actorUserId: auth.user.id,
        idempotencyKey,
        slotStartsUtc: parsed.data.slotStartsUtc,
        walkinName: parsed.data.walkinName,
        walkinPhone: parsed.data.walkinPhone,
        note: parsed.data.note ?? null,
      },
      idempotent: true,
    });
    return jsonResponse(data, status === 200 ? 200 : 201);
  } catch (err) {
    if (err instanceof OrdsError) {
      return errorResponse(err.status >= 400 ? err.status : 500, err.code, err.message);
    }
    return errorResponse(500, 'WALKIN_FAILED', 'Could not create walk-in booking.');
  }
};

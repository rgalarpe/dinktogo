import { z } from 'zod';
import { areSlotsConsecutiveHours, MAX_BOOKING_HOURS } from '../domain/slots';

const utcHourIsoSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:00:00Z$/, 'Slots must be UTC top-of-hour timestamps.');

export const createBookingSchema = z
  .object({
    courtId: z.coerce.number().int().positive(),
    slotStartsUtc: z
      .array(utcHourIsoSchema)
      .min(1, 'Select at least 1 hour.')
      .max(MAX_BOOKING_HOURS, `You can book at most ${MAX_BOOKING_HOURS} consecutive hours.`),
    note: z.string().trim().max(500, 'Note must be 500 characters or fewer.').optional(),
  })
  .refine((data) => areSlotsConsecutiveHours(data.slotStartsUtc), {
    message: 'Selected hours must be consecutive 1-hour slots.',
    path: ['slotStartsUtc'],
  });

export type CreateBookingInput = z.infer<typeof createBookingSchema>;

export const submitPaymentProofSchema = z
  .object({
    paymentRefLast5: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9]{5}$/, 'Enter the exact last 5 letters/digits of your payment reference.')
      .optional(),
    paymentProofImage: z
      .string()
      .max(65_000, 'Compressed receipt image is too large (max 65 KB).')
      .regex(/^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/=]+$/, 'Invalid receipt image format.')
      .optional(),
  })
  .refine((d) => Boolean(d.paymentRefLast5 || d.paymentProofImage), {
    message: 'Provide the last 5 digits of your reference number or attach a receipt screenshot.',
  });

export const cancelBookingSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

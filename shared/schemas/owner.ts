import { z } from 'zod';
import { areSlotsConsecutiveHours, MAX_BOOKING_HOURS } from '../domain/slots';
import { phPhoneSchema } from './auth';

export const denyBookingSchema = z.object({
  denialReasonCode: z.enum(['FRAUD_SUSPECTED', 'EMERGENCY_MAINTENANCE', 'OTHER']),
  note: z.string().trim().max(500, 'Note must be 500 characters or fewer.').optional(),
});

const utcHourIsoSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:00:00Z$/, 'Slots must be UTC top-of-hour timestamps.');

export const walkInSchema = z
  .object({
    courtId: z.coerce.number().int().positive(),
    slotStartsUtc: z
      .array(utcHourIsoSchema)
      .min(1, 'Select at least 1 hour.')
      .max(MAX_BOOKING_HOURS, `Maximum ${MAX_BOOKING_HOURS} consecutive hours.`),
    walkinName: z.string().trim().min(2, 'Enter the walk-in player name.').max(150),
    walkinPhone: phPhoneSchema,
    note: z.string().trim().max(500).optional(),
  })
  .refine((d) => areSlotsConsecutiveHours(d.slotStartsUtc), {
    message: 'Walk-in slots must be consecutive 1-hour slots.',
    path: ['slotStartsUtc'],
  });

export const courtAvailabilityUpdateSchema = z.object({
  status: z.enum(['ACTIVE', 'LOCKED', 'MAINTENANCE']),
  blockStartUtc: utcHourIsoSchema.optional(),
  blockEndUtc: utcHourIsoSchema.optional(),
  reason: z.string().trim().max(500).optional(),
  cancelAffected: z.boolean().optional(),
});

export const createCourtSchema = z.object({
  venueId: z.coerce.number().int().positive(),
  code: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .regex(/^[A-Za-z0-9-]+$/, 'Use letters, numbers, and hyphens (e.g. CT-05).'),
  name: z.string().trim().min(2).max(120),
  surfaceType: z.enum(['INDOOR_AC', 'OUTDOOR_COVERED', 'ROOFTOP_HARDCOURT']),
  hourlyRatePhp: z.coerce.number().int().min(50).max(50000),
});

export const updateCourtSchema = z.object({
  name: z.string().trim().min(2).max(120),
  surfaceType: z.enum(['INDOOR_AC', 'OUTDOOR_COVERED', 'ROOFTOP_HARDCOURT']),
  hourlyRatePhp: z.coerce.number().int().min(50).max(50000),
});

export const venueSettingsSchema = z
  .object({
    name: z.string().trim().min(2, 'Venue name is required.').max(200),
    address: z.string().trim().min(5, 'Full venue address is required.').max(400),
    openHour: z.coerce.number().int().min(0).max(23),
    closeHour: z.coerce.number().int().min(1).max(24),
    paymentInstructions: z.string().trim().min(5, 'Enter payment instructions.').max(1000),
  })
  .refine((d) => d.closeHour > d.openHour, {
    message: 'Closing hour must be later than opening hour.',
    path: ['closeHour'],
  });

export const ownerBookingStatusSchema = z.object({
  status: z.enum(['COMPLETED', 'NO_SHOW']),
});

export const cancelDecisionSchema = z.object({
  decision: z.enum(['APPROVE', 'DECLINE']),
  refundRefLast5: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{4,10}$/, 'Enter the last 5 characters of the refund reference number.')
    .optional(),
  refundProofImage: z
    .string()
    .startsWith('data:image/', 'Refund proof must be an image.')
    .max(120_000, 'Compressed refund screenshot is too large.')
    .optional(),
});

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required.').max(150),
  phone: phPhoneSchema,
  city: z.string().trim().min(2, 'City is required.').max(100),
});

export const adminUserStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED']),
});

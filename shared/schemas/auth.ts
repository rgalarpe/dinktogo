import { z } from 'zod';

/**
 * Normalizes Philippine mobile numbers:
 * Accepts `09XXXXXXXXX`, `9XXXXXXXXX`, or `+639XXXXXXXXX` (with optional spaces/dashes)
 * and normalizes to `+639XXXXXXXXX`.
 */
export function normalizePhPhone(raw: string): string | null {
  const cleaned = raw.replace(/[\s()-]/g, '');
  if (/^\+639\d{9}$/.test(cleaned)) {
    return cleaned;
  }
  if (/^639\d{9}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  if (/^09\d{9}$/.test(cleaned)) {
    return `+63${cleaned.slice(1)}`;
  }
  return null;
}

export const phPhoneSchema = z
  .string()
  .trim()
  .min(10, 'Enter a valid Philippine mobile number (e.g. 0917 123 4567).')
  .transform((val, ctx) => {
    const normalized = normalizePhPhone(val);
    if (!normalized) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Use Philippine mobile format: 09XXXXXXXXX or +639XXXXXXXXX.',
      });
      return z.NEVER;
    }
    return normalized;
  });

export const googleCredentialSchema = z.object({
  credential: z.string().min(20, 'Missing Google ID token.'),
  nonce: z.string().min(8).max(128).optional(),
});

export const demoOwnerLoginSchema = z.object({
  email: z.string().trim().email('Enter a valid seeded court owner email address.'),
});

const baseSignupFields = {
  fullName: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters.')
    .max(150, 'Full name is too long.'),
  phone: phPhoneSchema,
  city: z
    .string()
    .trim()
    .min(2, 'City is required.')
    .max(100, 'City name is too long.')
    .default('Cagayan de Oro'),
};

export const userSignupSchema = z.object({
  role: z.literal('USER'),
  ...baseSignupFields,
});

export const ownerSignupSchema = z.object({
  role: z.literal('OWNER'),
  ...baseSignupFields,
  businessName: z
    .string()
    .trim()
    .min(2, 'Business or venue name is required.')
    .max(200, 'Business name is too long.'),
  venueAddress: z
    .string()
    .trim()
    .min(5, 'Venue address is required.')
    .max(400, 'Venue address is too long.'),
  contactNumber: phPhoneSchema,
  declaredCourtCount: z.coerce
    .number()
    .int('Number of courts must be a whole number.')
    .min(1, 'Must have at least 1 court.')
    .max(100, 'Maximum 100 courts per registration.'),
});

export const signupSchema = z.discriminatedUnion('role', [userSignupSchema, ownerSignupSchema]);

export type GoogleCredentialInput = z.infer<typeof googleCredentialSchema>;
export type SignupInput = z.infer<typeof signupSchema>;

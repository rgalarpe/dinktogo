import { describe, expect, it } from 'vitest';
import { normalizePhPhone, signupSchema } from '@shared/schemas/auth';

describe('shared/schemas/auth', () => {
  it('normalizes Philippine mobile numbers into +639XXXXXXXXX format', () => {
    expect(normalizePhPhone('09171234567')).toBe('+639171234567');
    expect(normalizePhPhone('0917 123-4567')).toBe('+639171234567');
    expect(normalizePhPhone('+63 917 123 4567')).toBe('+639171234567');
    expect(normalizePhPhone('639171234567')).toBe('+639171234567');
    expect(normalizePhPhone('12345')).toBeNull();
    expect(normalizePhPhone('08171234567')).toBeNull();
  });

  it('validates a USER signup payload and strips unknown fields like email', () => {
    const result = signupSchema.safeParse({
      role: 'USER',
      email: 'spoofed@evil.example',
      fullName: 'Maria Santos',
      phone: '0917 888 9999',
      city: 'Cagayan de Oro',
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.role).toBe('USER');
      expect(result.data.phone).toBe('+639178889999');
      expect('email' in result.data).toBe(false);
    }
  });

  it('requires venue details for OWNER signup', () => {
    const missingFields = signupSchema.safeParse({
      role: 'OWNER',
      fullName: 'Marco V',
      phone: '09171234567',
      city: 'Cagayan de Oro',
    });
    expect(missingFields.success).toBe(false);

    const validOwner = signupSchema.safeParse({
      role: 'OWNER',
      fullName: 'Marco Villanueva',
      phone: '09171234567',
      city: 'Cagayan de Oro',
      businessName: 'CDO Dink Club',
      venueAddress: 'Lapasan, Cagayan de Oro',
      contactNumber: '09181234567',
      declaredCourtCount: 4,
    });
    expect(validOwner.success).toBe(true);
    if (validOwner.success && validOwner.data.role === 'OWNER') {
      expect(validOwner.data.contactNumber).toBe('+639181234567');
      expect(validOwner.data.declaredCourtCount).toBe(4);
    }
  });
});

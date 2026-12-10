import { Temporal } from 'temporal-polyfill';
import { describe, expect, it } from 'vitest';
import { calculateUtilizationPercent, formatPhp } from '@shared/domain/metrics';
import { rangesOverlapUtc } from '@shared/domain/overlaps';
import {
  areSlotsConsecutiveHours,
  buildCourtDaySlots,
  getManilaDayUtcBounds,
  isDateWithinBookingWindow,
} from '@shared/domain/slots';
import { createBookingSchema } from '@shared/schemas/booking';

describe('shared/domain/slots (Temporal Asia/Manila <-> UTC)', () => {
  it('handles Asia/Manila UTC+8 day boundaries accurately', () => {
    const bounds = getManilaDayUtcBounds('2026-12-09');
    expect(bounds.fromUtc).toBe('2026-12-08T16:00:00Z');
    expect(bounds.toUtc).toBe('2026-12-09T16:00:00Z');
  });

  it('builds 1-hour slots with PAST, PENDING, BOOKED, LOCKED, MAINTENANCE, and AVAILABLE states', () => {
    // 2026-12-09 08:30 Asia/Manila = 2026-12-09T00:30:00Z
    const now = Temporal.Instant.from('2026-12-09T00:30:00Z');

    const slots = buildCourtDaySlots({
      dateStr: '2026-12-09',
      openHour: 7,
      closeHour: 13,
      courtStatus: 'ACTIVE',
      occupiedSlots: [
        // 09:00 Manila = 01:00Z
        { slotStart: '2026-12-09T01:00:00Z', status: 'PENDING' },
        // 10:00 Manila = 02:00Z
        { slotStart: '2026-12-09T02:00:00Z', status: 'APPROVED' },
      ],
      blocks: [
        // 11:00-12:00 Manila = 03:00Z-04:00Z
        {
          blockStart: '2026-12-09T03:00:00Z',
          blockEnd: '2026-12-09T04:00:00Z',
          blockType: 'MAINTENANCE',
          reason: 'Net repair',
        },
      ],
      nowInstant: now,
    });

    expect(slots).toHaveLength(6);
    expect(slots[0]?.state).toBe('PAST'); // 07:00
    expect(slots[1]?.state).toBe('PAST'); // 08:00 (already started at 08:30)
    expect(slots[2]?.state).toBe('PENDING'); // 09:00
    expect(slots[3]?.state).toBe('BOOKED'); // 10:00
    expect(slots[4]?.state).toBe('MAINTENANCE'); // 11:00
    expect(slots[4]?.reason).toBe('Net repair');
    expect(slots[5]?.state).toBe('AVAILABLE'); // 12:00
  });

  it('enforces 1..3 consecutive top-of-hour slots', () => {
    expect(areSlotsConsecutiveHours(['2026-12-09T01:00:00Z'])).toBe(true);
    expect(areSlotsConsecutiveHours(['2026-12-09T01:00:00Z', '2026-12-09T02:00:00Z'])).toBe(true);
    expect(
      areSlotsConsecutiveHours([
        '2026-12-09T01:00:00Z',
        '2026-12-09T02:00:00Z',
        '2026-12-09T03:00:00Z',
      ]),
    ).toBe(true);
    // Gap between 01:00 and 03:00
    expect(areSlotsConsecutiveHours(['2026-12-09T01:00:00Z', '2026-12-09T03:00:00Z'])).toBe(false);
    // More than 3 hours
    expect(
      areSlotsConsecutiveHours([
        '2026-12-09T01:00:00Z',
        '2026-12-09T02:00:00Z',
        '2026-12-09T03:00:00Z',
        '2026-12-09T04:00:00Z',
      ]),
    ).toBe(false);
  });

  it('enforces the 30-day advance booking window in Asia/Manila', () => {
    const now = Temporal.Instant.from('2026-12-09T00:00:00Z'); // Dec 9, 08:00 Manila
    expect(isDateWithinBookingWindow('2026-12-08', now)).toBe(false);
    expect(isDateWithinBookingWindow('2026-12-09', now)).toBe(true);
    expect(isDateWithinBookingWindow('2027-01-08', now)).toBe(true); // +30 days
    expect(isDateWithinBookingWindow('2027-01-09', now)).toBe(false); // +31 days
  });
});

describe('shared/domain/overlaps & metrics & booking schema', () => {
  it('checks half-open UTC range overlaps', () => {
    expect(
      rangesOverlapUtc(
        '2026-12-09T01:00:00Z',
        '2026-12-09T02:00:00Z',
        '2026-12-09T02:00:00Z',
        '2026-12-09T03:00:00Z',
      ),
    ).toBe(false);
    expect(
      rangesOverlapUtc(
        '2026-12-09T01:00:00Z',
        '2026-12-09T03:00:00Z',
        '2026-12-09T02:00:00Z',
        '2026-12-09T04:00:00Z',
      ),
    ).toBe(true);
  });

  it('computes utilization % and PHP formatting', () => {
    expect(calculateUtilizationPercent(0, 16)).toBe(0);
    expect(calculateUtilizationPercent(8, 16)).toBe(50);
    expect(calculateUtilizationPercent(12, 0)).toBe(0);
    expect(formatPhp(1250)).toBe('₱1,250');
  });

  it('validates createBookingSchema', () => {
    const valid = createBookingSchema.safeParse({
      courtId: 1,
      slotStartsUtc: ['2026-12-09T01:00:00Z', '2026-12-09T02:00:00Z'],
      note: 'Bringing 4 players',
    });
    expect(valid.success).toBe(true);
  });
});

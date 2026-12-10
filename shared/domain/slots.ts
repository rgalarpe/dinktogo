import { Temporal } from 'temporal-polyfill';

export const APP_TIMEZONE = 'Asia/Manila';
export const MAX_BOOKING_HOURS = 3;
export const MAX_ADVANCE_DAYS = 30;

export type SlotState = 'AVAILABLE' | 'PENDING' | 'BOOKED' | 'LOCKED' | 'MAINTENANCE' | 'PAST';

export interface OccupiedSlotRecord {
  slotStart: string; // UTC ISO string YYYY-MM-DDTHH:00:00Z
  status: 'PENDING' | 'APPROVED' | string;
}

export interface CourtBlockRecord {
  blockStart: string; // UTC ISO
  blockEnd: string; // UTC ISO
  blockType: 'LOCKED' | 'MAINTENANCE';
  reason?: string | null;
}

export interface AvailabilitySlot {
  slotStartUtc: string;
  slotEndUtc: string;
  localHour: number;
  label: string; // e.g. "08:00 AM"
  state: SlotState;
  reason?: string | null;
}

/**
 * Returns today's calendar date (YYYY-MM-DD) in Asia/Manila.
 */
export function getTodayManilaDate(nowInstant?: Temporal.Instant): string {
  const instant = nowInstant ?? Temporal.Now.instant();
  return instant.toZonedDateTimeISO(APP_TIMEZONE).toPlainDate().toString();
}

/**
 * Returns selectable dates from today up to MAX_ADVANCE_DAYS ahead in Asia/Manila.
 */
export function getBookableDatesManila(nowInstant?: Temporal.Instant): string[] {
  const start = Temporal.PlainDate.from(getTodayManilaDate(nowInstant));
  const dates: string[] = [];
  for (let i = 0; i <= MAX_ADVANCE_DAYS; i += 1) {
    dates.push(start.add({ days: i }).toString());
  }
  return dates;
}

/**
 * Checks whether a YYYY-MM-DD local Manila date is within [today, today + MAX_ADVANCE_DAYS].
 */
export function isDateWithinBookingWindow(dateStr: string, nowInstant?: Temporal.Instant): boolean {
  try {
    const target = Temporal.PlainDate.from(dateStr);
    const today = Temporal.PlainDate.from(getTodayManilaDate(nowInstant));
    const maxDate = today.add({ days: MAX_ADVANCE_DAYS });
    return (
      Temporal.PlainDate.compare(target, today) >= 0 &&
      Temporal.PlainDate.compare(target, maxDate) <= 0
    );
  } catch {
    return false;
  }
}

/**
 * Computes the exact UTC [fromUtc, toUtc) window covering a full Asia/Manila calendar day.
 * Example: 2026-12-09 in Asia/Manila -> [2026-12-08T16:00:00Z, 2026-12-09T16:00:00Z).
 */
export function getManilaDayUtcBounds(dateStr: string): { fromUtc: string; toUtc: string } {
  const plainDate = Temporal.PlainDate.from(dateStr);
  const startZdt = plainDate.toZonedDateTime({
    timeZone: APP_TIMEZONE,
    plainTime: Temporal.PlainTime.from('00:00:00'),
  });
  const endZdt = plainDate.add({ days: 1 }).toZonedDateTime({
    timeZone: APP_TIMEZONE,
    plainTime: Temporal.PlainTime.from('00:00:00'),
  });

  return {
    fromUtc: startZdt.toInstant().toString(),
    toUtc: endZdt.toInstant().toString(),
  };
}

/**
 * Formats a UTC ISO timestamp as a 12-hour Asia/Manila time label (e.g. "08:00 AM").
 */
export function formatManilaTime(utcIso: string): string {
  const zdt = Temporal.Instant.from(utcIso).toZonedDateTimeISO(APP_TIMEZONE);
  return zdt.toLocaleString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * Formats a UTC ISO timestamp as a concise Asia/Manila date + time label.
 */
export function formatManilaDateTime(utcIso: string): string {
  const zdt = Temporal.Instant.from(utcIso).toZonedDateTimeISO(APP_TIMEZONE);
  return zdt.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * Formats a YYYY-MM-DD Manila calendar date for display (e.g. "Wed, Dec 9").
 */
export function formatManilaDateLabel(dateStr: string): string {
  const plain = Temporal.PlainDate.from(dateStr);
  return plain.toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Generates 1-hour availability slots for a court on a given Asia/Manila date.
 */
export function buildCourtDaySlots(params: {
  dateStr: string;
  openHour: number;
  closeHour: number;
  courtStatus: 'ACTIVE' | 'LOCKED' | 'MAINTENANCE';
  occupiedSlots: readonly OccupiedSlotRecord[];
  blocks: readonly CourtBlockRecord[];
  nowInstant?: Temporal.Instant;
}): AvailabilitySlot[] {
  const now = params.nowInstant ?? Temporal.Now.instant();
  const plainDate = Temporal.PlainDate.from(params.dateStr);

  const occupiedMap = new Map<string, string>();
  for (const occ of params.occupiedSlots) {
    const normalizedUtc = Temporal.Instant.from(occ.slotStart).toString();
    occupiedMap.set(normalizedUtc, occ.status);
  }

  const parsedBlocks = params.blocks.map((b) => ({
    start: Temporal.Instant.from(b.blockStart),
    end: Temporal.Instant.from(b.blockEnd),
    blockType: b.blockType,
    reason: b.reason,
  }));

  const slots: AvailabilitySlot[] = [];

  for (let hour = params.openHour; hour < params.closeHour; hour += 1) {
    const startZdt = plainDate.toZonedDateTime({
      timeZone: APP_TIMEZONE,
      plainTime: Temporal.PlainTime.from({ hour, minute: 0, second: 0 }),
    });
    const startInstant = startZdt.toInstant();
    const endInstant = startInstant.add({ hours: 1 });
    const startUtc = startInstant.toString();
    const endUtc = endInstant.toString();

    let state: SlotState = 'AVAILABLE';
    let reason: string | null | undefined;

    if (Temporal.Instant.compare(startInstant, now) <= 0) {
      state = 'PAST';
    } else if (params.courtStatus === 'MAINTENANCE') {
      state = 'MAINTENANCE';
    } else if (params.courtStatus === 'LOCKED') {
      state = 'LOCKED';
    } else {
      const occStatus = occupiedMap.get(startUtc);
      if (occStatus === 'PENDING') {
        state = 'PENDING';
      } else if (occStatus) {
        state = 'BOOKED';
      } else {
        const overlappingBlock = parsedBlocks.find(
          (blk) =>
            Temporal.Instant.compare(blk.start, endInstant) < 0 &&
            Temporal.Instant.compare(blk.end, startInstant) > 0,
        );
        if (overlappingBlock) {
          state = overlappingBlock.blockType;
          reason = overlappingBlock.reason;
        }
      }
    }

    slots.push({
      slotStartUtc: startUtc,
      slotEndUtc: endUtc,
      localHour: hour,
      label: startZdt.toLocaleString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }),
      state,
      reason,
    });
  }

  return slots;
}

/**
 * Validates that selected UTC slot timestamps are 1..3 consecutive 1-hour slots
 * aligned to the top of the hour (:00:00Z).
 */
export function areSlotsConsecutiveHours(slotStartsUtc: readonly string[]): boolean {
  if (slotStartsUtc.length < 1 || slotStartsUtc.length > MAX_BOOKING_HOURS) {
    return false;
  }

  try {
    const instants = slotStartsUtc
      .map((s) => Temporal.Instant.from(s))
      .sort(Temporal.Instant.compare);

    for (let i = 0; i < instants.length; i += 1) {
      const inst = instants[i];
      if (!inst) {
        return false;
      }
      const zdt = inst.toZonedDateTimeISO('UTC');
      if (zdt.minute !== 0 || zdt.second !== 0 || zdt.millisecond !== 0) {
        return false;
      }
      if (i > 0) {
        const prev = instants[i - 1];
        if (!prev || prev.until(inst).total({ unit: 'hour' }) !== 1) {
          return false;
        }
      }
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Computes human-readable countdown from now until a future UTC timestamp using Temporal.Duration.
 */
export function formatCountdownUntil(targetUtc: string, nowInstant?: Temporal.Instant): string {
  const now = (nowInstant ?? Temporal.Now.instant()).toZonedDateTimeISO(APP_TIMEZONE);
  const target = Temporal.Instant.from(targetUtc).toZonedDateTimeISO(APP_TIMEZONE);
  const diff = now.until(target, { largestUnit: 'day', smallestUnit: 'minute' });
  if (diff.sign <= 0) {
    return 'Starting now';
  }
  const parts: string[] = [];
  if (diff.days > 0) {
    parts.push(`${diff.days}d`);
  }
  if (diff.hours > 0) {
    parts.push(`${diff.hours}h`);
  }
  if (diff.minutes > 0 || parts.length === 0) {
    parts.push(`${diff.minutes}m`);
  }
  return `in ${parts.join(' ')}`;
}

import { Temporal } from 'temporal-polyfill';

/**
 * Pure half-open interval overlap check: [startA, endA) overlaps [startB, endB).
 */
export function rangesOverlapUtc(
  startA: string,
  endA: string,
  startB: string,
  endB: string,
): boolean {
  const a0 = Temporal.Instant.from(startA);
  const a1 = Temporal.Instant.from(endA);
  const b0 = Temporal.Instant.from(startB);
  const b1 = Temporal.Instant.from(endB);

  return Temporal.Instant.compare(a0, b1) < 0 && Temporal.Instant.compare(b0, a1) < 0;
}

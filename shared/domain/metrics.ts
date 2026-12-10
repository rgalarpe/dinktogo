/**
 * Pure dashboard metric calculations (shared across Owner & Admin dashboards).
 */
export function calculateUtilizationPercent(bookedHours: number, availableHours: number): number {
  if (availableHours <= 0 || bookedHours <= 0) {
    return 0;
  }
  const ratio = (bookedHours / availableHours) * 100;
  return Math.min(100, Math.round(ratio));
}

export function formatPhp(amount: number): string {
  return `₱${Math.round(amount).toLocaleString('en-PH')}`;
}

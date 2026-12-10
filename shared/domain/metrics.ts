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

export function formatSurfaceType(surfaceType: string): string {
  switch (surfaceType) {
    case 'INDOOR_AC':
      return 'Indoor AC';
    case 'OUTDOOR_COVERED':
      return 'Outdoor Covered';
    case 'ROOFTOP_HARDCOURT':
      return 'Outdoor (Open Air)';
    default:
      return surfaceType.replaceAll('_', ' ');
  }
}

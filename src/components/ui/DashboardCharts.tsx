import { getTodayManilaDate } from '@shared/domain/slots';
import type { DailyBookingPoint } from '@shared/types/api';
import { Temporal } from 'temporal-polyfill';

interface UtilizationRingProps {
  percent: number;
  label: string;
}

export function UtilizationRing({ percent, label }: UtilizationRingProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - clamped / 100);

  return (
    <div
      className="progress-ring-wrapper"
      role="progressbar"
      aria-label={label}
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuetext={`${clamped}%`}
    >
      <svg className="progress-ring-svg" viewBox="0 0 100 100" aria-hidden="true">
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke="var(--color-surface-muted)"
          strokeWidth="12"
        />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke="var(--color-secondary)"
          strokeWidth="12"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="butt"
          transform="rotate(-90 50 50)"
        />
        <circle
          cx="50"
          cy="50"
          r={radius + 6}
          fill="none"
          stroke="var(--color-outline)"
          strokeWidth="2"
        />
        <circle
          cx="50"
          cy="50"
          r={radius - 6}
          fill="none"
          stroke="var(--color-outline)"
          strokeWidth="2"
        />
      </svg>
      <div className="progress-ring-content" aria-hidden="true">
        {clamped}%
      </div>
    </div>
  );
}

interface BookingsBarChartProps {
  data: readonly DailyBookingPoint[];
  caption: string;
}

/**
 * Zero-dependency accessible 14-day SVG bar chart with screen-reader <table> alternative.
 */
export function BookingsBarChart({ data, caption }: BookingsBarChartProps) {
  const today = Temporal.PlainDate.from(getTodayManilaDate());
  const byDate = new Map<string, number>();
  for (const pt of data) {
    byDate.set(pt.date, Number(pt.count ?? 0));
  }

  const series: DailyBookingPoint[] = [];
  for (let i = 13; i >= 0; i -= 1) {
    const d = today.subtract({ days: i }).toString();
    series.push({ date: d, count: byDate.get(d) ?? 0 });
  }

  const maxCount = Math.max(1, ...series.map((s) => s.count));
  const total14d = series.reduce((sum, s) => sum + s.count, 0);

  return (
    <div>
      <svg
        className="bar-chart-svg"
        viewBox="0 0 280 96"
        role="img"
        aria-label={`${caption}: ${total14d} total bookings across the last 14 days`}
      >
        <line x1="0" y1="88" x2="280" y2="88" className="bar-chart-baseline" />
        {series.map((pt, idx) => {
          const barHeight = Math.max(4, Math.round((pt.count / maxCount) * 76));
          const x = idx * 20 + 2;
          const y = 88 - barHeight;
          return (
            <rect
              key={pt.date}
              x={x}
              y={y}
              width={15}
              height={barHeight}
              className="bar-chart-rect"
            >
              <title>
                {pt.date}: {pt.count} {pt.count === 1 ? 'booking' : 'bookings'}
              </title>
            </rect>
          );
        })}
      </svg>

      {/* Screen-reader accessible data table alternative */}
      <table className="sr-only">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Bookings</th>
          </tr>
        </thead>
        <tbody>
          {series.map((pt) => (
            <tr key={pt.date}>
              <td>{pt.date}</td>
              <td>{pt.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

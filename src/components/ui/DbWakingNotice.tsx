interface DbWakingNoticeProps {
  visible: boolean;
  attempt?: number;
}

export function DbWakingNotice({ visible, attempt = 1 }: DbWakingNoticeProps) {
  if (!visible) {
    return null;
  }

  return (
    <div className="db-waking-banner" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <div>
        <strong className="mono-metric">WAKING UP COURT DATABASE…</strong>
        <p>
          Our free-tier Oracle database pauses after idle periods. Retrying automatically (attempt{' '}
          {attempt} of 3).
        </p>
      </div>
    </div>
  );
}

import type { ReactNode } from 'react';
import { SiteHeader } from './SiteHeader';

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  return (
    <>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <SiteHeader />

      <main id="main-content" className="container main-content" tabIndex={-1}>
        {children}
      </main>

      <footer className="site-footer">
        <div
          className="container site-footer-inner"
          style={{ justifyContent: 'center', textAlign: 'center' }}
        >
          <span className="mono-metric">
            DINKTOGO &middot;{' '}
            <span style={{ fontSize: '1.3em', verticalAlign: '-0.06em' }} aria-hidden="true">
              &copy;
            </span>
            <span className="sr-only">Copyright</span> {new Date().getFullYear()}{' '}
            <a
              href="https://rommel.is-a.dev"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                color: 'inherit',
                textDecoration: 'underline',
                textUnderlineOffset: '3px',
              }}
            >
              rommel.is-a.dev
            </a>
          </span>
        </div>
      </footer>
    </>
  );
}

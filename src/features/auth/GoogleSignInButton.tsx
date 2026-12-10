import { useEffect, useRef, useState } from 'react';

interface GisCredentialResponse {
  credential?: string;
}

interface GoogleAccountsId {
  initialize: (config: {
    client_id: string;
    callback: (response: GisCredentialResponse) => void;
    nonce?: string;
    ux_mode?: 'popup' | 'redirect';
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      type?: 'standard' | 'icon';
      theme?: 'outline' | 'filled_blue' | 'filled_black';
      size?: 'large' | 'medium' | 'small';
      text?: 'signin_with' | 'signup_with' | 'continue_with';
      shape?: 'rectangular' | 'pill';
      width?: number;
    },
  ) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsId;
      };
    };
  }
}

const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

let gisLoadPromise: Promise<void> | null = null;

function loadGisScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.resolve();
  }
  if (window.google?.accounts?.id) {
    return Promise.resolve();
  }
  if (gisLoadPromise) {
    return gisLoadPromise;
  }

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SCRIPT_SRC}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Google script')), {
        once: true,
      });
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Google Identity Services.'));
    document.head.append(script);
  });

  return gisLoadPromise;
}

function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

interface GoogleSignInButtonProps {
  text: 'continue_with' | 'signin_with';
  onCredential: (credential: string, nonce: string) => void;
  onError?: (message: string) => void;
}

export function GoogleSignInButton({ text, onCredential, onError }: GoogleSignInButtonProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const callbackRef = useRef(onCredential);
  callbackRef.current = onCredential;

  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!clientId || clientId.startsWith('your-google-oauth-client-id')) {
      return;
    }

    let cancelled = false;
    const nonce = generateNonce();

    void loadGisScript()
      .then(() => {
        if (cancelled) {
          return;
        }
        const gsi = window.google?.accounts?.id;
        const container = containerRef.current;
        if (!gsi || !container) {
          setLoadError('Google Identity Services did not initialize.');
          return;
        }

        container.replaceChildren();
        gsi.initialize({
          client_id: clientId,
          nonce,
          ux_mode: 'popup',
          callback: (response) => {
            if (response.credential) {
              callbackRef.current(response.credential, nonce);
            } else {
              onError?.('Google did not return a verification token. Please try again.');
            }
          },
        });

        const buttonWidth = Math.max(
          240,
          Math.min(400, Math.floor(container.parentElement?.clientWidth ?? 400)),
        );

        gsi.renderButton(container, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          text,
          shape: 'rectangular',
          width: buttonWidth,
        });
      })
      .catch(() => {
        if (!cancelled) {
          const msg = 'Could not load Google Sign-In. Check your connection or ad blocker.';
          setLoadError(msg);
          onError?.(msg);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [clientId, text, onError]);

  if (!clientId || clientId.startsWith('your-google-oauth-client-id')) {
    return (
      <div className="form-alert form-alert--error" role="status">
        <strong>Google Client ID not configured yet.</strong> Follow Step 5 in{' '}
        <code>docs/DEPLOYMENT.md</code> and set <code>VITE_GOOGLE_CLIENT_ID</code> in{' '}
        <code>.env.local</code>.
      </div>
    );
  }

  return (
    <div className="gis-container">
      <div ref={containerRef} />
      {loadError && (
        <p className="error-msg error-msg--visible" role="alert">
          {loadError}
        </p>
      )}
    </div>
  );
}

// Minimal loader for Google Identity Services ("Sign in with Google"). The script is fetched only once the
// API has told the page which OAuth client ID to use, and only when a sign-in button is actually shown.

interface GoogleIdentity {
  initialize(options: { client_id: string; ux_mode: 'popup'; callback: (response: { credential?: string }) => void }): void;
  renderButton(parent: HTMLElement, options: Record<string, string | number>): void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdentity } };
  }
}

let loading: Promise<GoogleIdentity> | null = null;
let listener: ((credential: string) => void) | null = null;

/** Who receives the ID token when the visitor finishes Google's popup; null while no button is on screen. */
export const setCredentialListener = (next: ((credential: string) => void) | null) => {
  listener = next;
};

export const loadGoogleIdentity = (clientId: string): Promise<GoogleIdentity> =>
  (loading ??= new Promise<GoogleIdentity>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => {
      const identity = window.google?.accounts.id;
      if (!identity) return script.onerror?.('load');
      // Google allows a single initialize() per page, so the callback forwards to whichever button is mounted.
      identity.initialize({
        client_id: clientId,
        ux_mode: 'popup',
        callback: ({ credential }) => {
          if (credential) listener?.(credential);
        },
      });
      resolve(identity);
    };
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error('No se pudo cargar el inicio de sesión de Google.'));
    };
    document.head.append(script);
  }));

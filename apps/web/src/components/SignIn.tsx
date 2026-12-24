import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Stack, Typography, useTheme } from '@mui/material';
import { loadGoogleIdentity, setCredentialListener } from '../lib/googleIdentity';
import type { Session } from '../lib/useSession';

interface Props {
  session: Session;
  /** Why the visitor is being asked to sign in at this point. */
  reason: string;
}

const SignIn = ({ session, reason }: Props) => {
  const { googleClientId, demoLogin, signInWithGoogle, signInWithDemoAccount } = session;
  const mode = useTheme().palette.mode;
  const buttonRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (signIn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await signIn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión.');
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!googleClientId) return;
    let cancelled = false;
    setCredentialListener((credential) => void run(() => signInWithGoogle(credential)));
    loadGoogleIdentity(googleClientId).then(
      (identity) => {
        if (cancelled || !buttonRef.current) return;
        buttonRef.current.replaceChildren();
        identity.renderButton(buttonRef.current, {
          type: 'standard',
          theme: mode === 'dark' ? 'filled_black' : 'outline',
          size: 'large',
          shape: 'pill',
          text: 'continue_with',
          locale: 'es-419',
        });
      },
      () => {
        if (!cancelled) setError('No se pudo cargar el inicio de sesión de Google. Revisa tu conexión o tu bloqueador de anuncios y recarga la página.');
      },
    );
    return () => {
      cancelled = true;
      setCredentialListener(null);
    };
  }, [googleClientId, mode, signInWithGoogle]);

  return (
    <Box sx={{ p: { xs: 2, sm: 2.5 }, borderRadius: '16px', border: '1px solid', borderColor: 'divider', bgcolor: 'background.paper' }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ alignItems: { sm: 'center' }, justifyContent: 'space-between' }}>
        <Typography sx={{ fontWeight: 500 }}>{reason}</Typography>
        {googleClientId ? (
          // Google draws its own button inside this box; 44px is the height of its "large" size.
          <Box ref={buttonRef} sx={{ minHeight: 44, flexShrink: 0, opacity: busy ? 0.5 : 1, pointerEvents: busy ? 'none' : 'auto' }} />
        ) : (
          demoLogin && (
            <Button variant="contained" disabled={busy} onClick={() => void run(signInWithDemoAccount)} sx={{ flexShrink: 0 }}>
              Continuar con una cuenta de prueba
            </Button>
          )
        )}
      </Stack>
      {error && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {error}
        </Alert>
      )}
      <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1.5 }}>
        {googleClientId
          ? 'Tu cuenta de Google solo se usa para identificarte y limitar el uso del panel. Recibimos tu nombre y tu dirección de correo; no tenemos acceso a tus correos ni a tus archivos.'
          : 'Modo demo: no se usa Google ni IA real.'}
      </Typography>
    </Box>
  );
};

export default SignIn;

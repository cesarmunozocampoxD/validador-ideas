import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import { Box, useTheme } from '@mui/material';
import { loadTurnstile, type TurnstileApi } from '../lib/turnstile';

export interface TurnstileHandle {
  reset: () => void;
}

interface Props {
  siteKey: string;
  onToken: (token: string | null) => void;
  onUnavailable: () => void;
  ref?: Ref<TurnstileHandle>;
}

const Turnstile = ({ siteKey, onToken, onUnavailable, ref }: Props) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetRef = useRef<{ api: TurnstileApi; id: string } | null>(null);
  const callbacks = useRef({ onToken, onUnavailable });
  callbacks.current = { onToken, onUnavailable };
  const mode = useTheme().palette.mode;

  useImperativeHandle(ref, () => ({
    reset: () => {
      callbacks.current.onToken(null);
      if (widgetRef.current) widgetRef.current.api.reset(widgetRef.current.id);
    },
  }));

  useEffect(() => {
    let cancelled = false;
    loadTurnstile()
      .then((api) => {
        if (cancelled || !containerRef.current) return;
        const id = api.render(containerRef.current, {
          sitekey: siteKey,
          theme: mode,
          language: 'es',
          appearance: 'interaction-only',
          callback: (token) => callbacks.current.onToken(token),
          'expired-callback': () => callbacks.current.onToken(null),
          'error-callback': () => callbacks.current.onUnavailable(),
        });
        widgetRef.current = { api, id };
      })
      .catch(() => {
        if (!cancelled) callbacks.current.onUnavailable();
      });
    return () => {
      cancelled = true;
      if (widgetRef.current) widgetRef.current.api.remove(widgetRef.current.id);
      widgetRef.current = null;
      callbacks.current.onToken(null);
    };
  }, [siteKey, mode]);

  return <Box ref={containerRef} sx={{ mt: 1.5, '&:empty': { display: 'none' } }} />;
};

export default Turnstile;

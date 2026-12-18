import { useCallback, useEffect, useState } from 'react';
import type { PaletteMode } from '@mui/material';
import { themeColor } from './theme';

const STORAGE_KEY = 'validador:theme';

const initialMode = (): PaletteMode => {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {
    // Storage unavailable; fall back to the system preference.
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
};

export const useThemeMode = () => {
  const [mode, setMode] = useState<PaletteMode>(initialMode);

  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', themeColor(mode));
  }, [mode]);

  const toggle = useCallback(() => {
    setMode((prev) => {
      const next = prev === 'light' ? 'dark' : 'light';
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // Theme still changes for this visit.
      }
      return next;
    });
  }, []);

  return [mode, toggle] as const;
};

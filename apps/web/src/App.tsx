import { lazy, Suspense, useMemo, useState } from 'react';
import { Box, CircularProgress, CssBaseline, ThemeProvider } from '@mui/material';
import AppHeader from './components/AppHeader';
import Intro from './components/Intro';
import { useChat } from './lib/useChat';
import { createAppTheme } from './theme/theme';
import { useThemeMode } from './theme/useThemeMode';

const ChatView = lazy(() => import('./components/ChatView'));
const BriefDialog = lazy(() => import('./components/BriefDialog'));

const Loader = () => (
  <Box sx={{ flex: 1, display: 'grid', placeItems: 'center' }}>
    <CircularProgress aria-label="Cargando" />
  </Box>
);

const App = () => {
  const [mode, toggleMode] = useThemeMode();
  const theme = useMemo(() => createAppTheme(mode), [mode]);
  const { state, send, reset, markLeadSent } = useChat();
  const [briefOpen, setBriefOpen] = useState(false);
  const started = state.messages.length > 0;

  const startOver = () => {
    if (state.hasLead || window.confirm('¿Empezar con una idea nueva? La conversación actual se cerrará.')) {
      setBriefOpen(false);
      reset();
    }
  };

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Box sx={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column' }}>
        <AppHeader mode={mode} onToggleMode={toggleMode} onReset={started ? startOver : undefined} />
        {state.phase === 'restoring' ? (
          <Loader />
        ) : started ? (
          <Suspense fallback={<Loader />}>
            <ChatView state={state} onSend={send} onOpenBrief={() => setBriefOpen(true)} />
          </Suspense>
        ) : (
          <Intro onStart={send} disabled={state.phase !== 'idle'} error={state.error} />
        )}
      </Box>
      {started && (
        <Suspense fallback={null}>
          <BriefDialog
            open={briefOpen}
            onClose={() => setBriefOpen(false)}
            conversationId={state.conversationId}
            messageCount={state.messages.length}
            hasLead={state.hasLead}
            onLeadSent={markLeadSent}
          />
        </Suspense>
      )}
    </ThemeProvider>
  );
};

export default App;

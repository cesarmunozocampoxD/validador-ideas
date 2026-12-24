import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Box, CircularProgress, CssBaseline, ThemeProvider } from '@mui/material';
import AppHeader from './components/AppHeader';
import Intro from './components/Intro';
import NewIdeaDialog from './components/NewIdeaDialog';
import { useChat } from './lib/useChat';
import { useSession } from './lib/useSession';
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
  const session = useSession();
  const { user } = session;
  // Until the API says who is signed in (or that it can't be reached) there is nothing to restore.
  const account = session.ready ? (user?.email ?? null) : session.error ? null : undefined;
  const { state, send, reset, markLeadSent } = useChat(account, session.reload);
  const [briefOpen, setBriefOpen] = useState(false);
  const [newIdeaOpen, setNewIdeaOpen] = useState(false);
  const started = state.messages.length > 0;

  // The brief and the contact form need a session; when it ends they give way to the sign-in prompt.
  useEffect(() => {
    if (!user) {
      setBriefOpen(false);
      setNewIdeaOpen(false);
    }
  }, [user]);

  const askToStartOver = () => {
    // The dialog says how many conversations are left, so it asks for the current number.
    session.reload();
    setNewIdeaOpen(true);
  };

  const startOver = () => {
    setNewIdeaOpen(false);
    setBriefOpen(false);
    reset();
  };

  const signOut = () => {
    // The conversation stays saved in this browser and comes back when its owner signs in again.
    // If the request fails the session is still open, so the screen is left as it is.
    session.signOut().then(
      () => reset(true),
      () => {},
    );
  };

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Box sx={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column' }}>
        <AppHeader
          mode={mode}
          onToggleMode={toggleMode}
          onReset={started && user ? askToStartOver : undefined}
          user={user}
          quota={session.quota}
          onSignOut={signOut}
        />
        {state.phase === 'restoring' ? (
          <Loader />
        ) : started ? (
          <Suspense fallback={<Loader />}>
            <ChatView state={state} session={session} onSend={send} onOpenBrief={() => setBriefOpen(true)} />
          </Suspense>
        ) : (
          <Intro session={session} onStart={send} disabled={state.phase !== 'idle'} error={state.error} unsent={state.unsent} />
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
            user={user}
            onLeadSent={markLeadSent}
          />
        </Suspense>
      )}
      <NewIdeaDialog open={newIdeaOpen} quota={session.quota} onCancel={() => setNewIdeaOpen(false)} onConfirm={startOver} />
    </ThemeProvider>
  );
};

export default App;

import { useEffect, useRef } from 'react';
import { Alert, Box, Container, Stack, Typography } from '@mui/material';
import { CONSULTANT_NAME } from '../config';
import type { ChatState } from '../lib/useChat';
import type { Session } from '../lib/useSession';
import Composer from './Composer';
import { AgentMessage, TypingDots, UserMessage } from './Message';
import PanelSidebar, { BriefButton } from './PanelSidebar';
import SignIn from './SignIn';

interface Props {
  state: ChatState;
  session: Session;
  onSend: (text: string) => void;
  onOpenBrief: () => void;
}

const isNearBottom = () => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 160;

const ChatView = ({ state, session, onSend, onOpenBrief }: Props) => {
  const endRef = useRef<HTMLDivElement>(null);
  const draftLength = state.drafts.reduce((sum, d) => sum + d.text.length, 0);
  const lastCount = useRef(0);

  useEffect(() => {
    const previous = lastCount.current;
    const grew = state.messages.length !== previous;
    lastCount.current = state.messages.length;
    if (grew || isNearBottom()) {
      endRef.current?.scrollIntoView({ behavior: grew && previous > 0 ? 'smooth' : 'auto', block: 'end' });
    }
  }, [state.messages.length, state.drafts.length, draftLength, state.phase]);

  const outOfTurns = state.turnsLeft === 0;

  return (
    <Container component="main" maxWidth="lg" sx={{ flex: 1, display: 'grid', gap: 5, gridTemplateColumns: { xs: '1fr', md: '260px 1fr' }, py: { xs: 3, md: 5 } }}>
      <Box sx={{ display: { xs: 'none', md: 'block' } }}>
        <PanelSidebar state={state} onOpenBrief={onOpenBrief} briefDisabled={!session.user} />
      </Box>

      <Box sx={{ minWidth: 0, maxWidth: 760, width: '100%', display: 'flex', flexDirection: 'column' }}>
        <Stack spacing={3.5} sx={{ flex: 1, pb: 3 }} aria-live="polite">
          {state.messages.map((m) =>
            m.role === 'user' ? (
              <UserMessage key={m.id} content={m.content} />
            ) : (
              <AgentMessage key={m.id} agent={m.agent ?? 'moderador'} content={m.content} />
            ),
          )}
          {state.drafts.map((d) => (
            <AgentMessage key={`draft-${d.agent}`} agent={d.agent} content={d.text} streaming />
          ))}
          {state.phase === 'routing' && (
            <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', color: 'text.secondary' }}>
              <TypingDots />
              <Typography variant="body2">El moderador está organizando al panel…</Typography>
            </Stack>
          )}
          {state.error && <Alert severity="error">{state.error}</Alert>}
          <Box ref={endRef} sx={{ scrollMarginBottom: { xs: 200, md: 140 } }} />
        </Stack>

        <Box sx={{ position: 'sticky', bottom: 0, pt: 1.5, pb: { xs: 2, md: 3 }, bgcolor: 'background.default' }}>
          <Box sx={{ display: { xs: 'flex', md: 'none' }, justifyContent: 'center', mb: 1.5 }}>
            <BriefButton state={state} onOpenBrief={onOpenBrief} disabled={!session.user} />
          </Box>
          {!session.user ? (
            <SignIn session={session} reason="Tu sesión terminó. Inicia sesión de nuevo para seguir con esta conversación." />
          ) : outOfTurns ? (
            <Alert severity="info">
              Llegaste al límite de mensajes de esta conversación. Genera tu resumen para continuar con {CONSULTANT_NAME}.
            </Alert>
          ) : (
            <Composer onSend={onSend} disabled={state.phase !== 'idle'} seed={state.unsent} placeholder="Responde o pregunta lo que quieras al panel…" />
          )}
        </Box>
      </Box>
    </Container>
  );
};

export default ChatView;

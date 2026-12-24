import { Box, Button, Stack, Typography } from '@mui/material';
import DescriptionOutlined from '@mui/icons-material/DescriptionOutlined';
import CheckCircleOutline from '@mui/icons-material/CheckCircleOutlineOutlined';
import { AGENTS, AGENT_IDS, type AgentId } from '@validador/shared';
import { CONSULTANT_NAME } from '../config';
import type { ChatState } from '../lib/useChat';
import AgentAvatar from './AgentAvatar';

const activeAgents = (state: ChatState): Set<AgentId> => {
  if (state.phase === 'routing') return new Set(['moderador']);
  return new Set(state.drafts.map((d) => d.agent));
};

interface BriefButtonProps {
  state: ChatState;
  onOpenBrief: () => void;
  /** The brief needs a session; without one the button waits for the visitor to sign in again. */
  disabled: boolean;
  fullWidth?: boolean;
}

export const BriefButton = ({ state, onOpenBrief, disabled, fullWidth = false }: BriefButtonProps) => {
  if (state.hasLead) {
    return (
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', color: 'success.main' }}>
        <CheckCircleOutline fontSize="small" />
        <Typography variant="body2">Resumen enviado a {CONSULTANT_NAME}</Typography>
      </Stack>
    );
  }
  const hasUserMessage = state.messages.some((m) => m.role === 'user' && m.id >= 0);
  return (
    <Button
      variant={state.readyForBrief ? 'contained' : 'outlined'}
      startIcon={<DescriptionOutlined />}
      onClick={onOpenBrief}
      disabled={disabled || !hasUserMessage || state.phase !== 'idle'}
      fullWidth={fullWidth}
    >
      {state.readyForBrief ? 'Generar resumen' : 'Ver resumen preliminar'}
    </Button>
  );
};

interface Props {
  state: ChatState;
  onOpenBrief: () => void;
  briefDisabled: boolean;
}

const PanelSidebar = ({ state, onOpenBrief, briefDisabled }: Props) => {
  const active = activeAgents(state);
  return (
    <Stack spacing={3} sx={{ position: 'sticky', top: 88 }}>
      <Box>
        <Typography variant="overline" color="text.secondary" component="h2">
          Panel
        </Typography>
        <Stack spacing={1.5} sx={{ mt: 1.5 }}>
          {AGENT_IDS.map((id) => (
            <Stack key={id} direction="row" spacing={1.5} sx={{ alignItems: 'center', opacity: active.size && !active.has(id) ? 0.55 : 1, transition: 'opacity .2s' }}>
              <AgentAvatar agent={id} size={32} active={active.has(id)} />
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontSize: '0.9rem', fontWeight: 600, lineHeight: 1.3 }}>{AGENTS[id].name}</Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', lineHeight: 1.3 }}>
                  {active.has(id) ? (state.phase === 'routing' ? 'Organizando al panel…' : 'Escribiendo…') : AGENTS[id].role}
                </Typography>
              </Box>
            </Stack>
          ))}
        </Stack>
      </Box>

      <Box sx={{ p: 2.5, borderRadius: '16px', border: '1px solid', borderColor: 'divider', bgcolor: 'background.paper' }}>
        <Typography variant="h6" component="h2">
          Tu resumen
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, mb: 2 }}>
          {state.readyForBrief
            ? 'El panel ya tiene suficiente información. Genera tu brief con alcance, riesgos y presupuesto estimado.'
            : 'Sigue conversando para un resumen más preciso, o genera uno preliminar cuando quieras.'}
        </Typography>
        <BriefButton state={state} onOpenBrief={onOpenBrief} disabled={briefDisabled} fullWidth />
        {state.turnsLeft !== null && (
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>
            Mensajes disponibles en esta conversación: {state.turnsLeft}
          </Typography>
        )}
      </Box>
    </Stack>
  );
};

export default PanelSidebar;

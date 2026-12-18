import { Box, Stack, Typography, keyframes } from '@mui/material';
import { AGENTS, type AgentId } from '@validador/shared';
import AgentAvatar from './AgentAvatar';
import Markdown from './Markdown';

const blink = keyframes`50% { opacity: 0; }`;
const bounce = keyframes`0%, 80%, 100% { transform: translateY(0); opacity: .4; } 40% { transform: translateY(-4px); opacity: 1; }`;

export const TypingDots = () => (
  <Stack direction="row" spacing={0.6} sx={{ py: 1 }} aria-label="Escribiendo">
    {[0, 1, 2].map((i) => (
      <Box
        key={i}
        sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: 'text.secondary', animation: `${bounce} 1.2s ${i * 0.15}s infinite` }}
      />
    ))}
  </Stack>
);

export const UserMessage = ({ content }: { content: string }) => (
  <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
    <Box
      sx={{
        maxWidth: '85%',
        px: 2,
        py: 1.25,
        borderRadius: '18px 18px 4px 18px',
        bgcolor: 'background.accentSoft',
        border: '1px solid',
        borderColor: 'divider',
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
      }}
    >
      <Typography component="p" sx={{ fontSize: '0.98rem' }}>
        {content}
      </Typography>
    </Box>
  </Box>
);

interface AgentMessageProps {
  agent: AgentId;
  content: string;
  streaming?: boolean;
}

export const AgentMessage = ({ agent, content, streaming = false }: AgentMessageProps) => {
  const profile = AGENTS[agent];
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'flex-start' }}>
      <AgentAvatar agent={agent} active={streaming} />
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline', mb: 0.25 }}>
          <Typography sx={{ fontWeight: 600, fontSize: '0.9rem', color: profile.color }}>{profile.name}</Typography>
          <Typography variant="caption" color="text.secondary">
            {profile.role}
          </Typography>
        </Stack>
        {streaming && !content ? (
          <TypingDots />
        ) : (
          <Box
            sx={
              streaming
                ? { '& > div > :last-child::after': { content: '"▍"', ml: 0.25, color: profile.color, animation: `${blink} 1s steps(1) infinite` } }
                : undefined
            }
          >
            <Markdown>{content}</Markdown>
          </Box>
        )}
      </Box>
    </Stack>
  );
};

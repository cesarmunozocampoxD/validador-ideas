import { AGENTS, type ChatMessage } from '@validador/shared';

const escapeTags = (text: string) => text.replace(/<\/?(conversacion|mensaje)\b[^>]*>/gi, '');

// The panel has several voices, so instead of mapping them onto user/assistant turns each agent
// reads the whole conversation as a tagged transcript and writes only its own next intervention.
export const formatTranscript = (messages: ChatMessage[]): string => {
  const body = messages
    .map((m) => {
      const author = m.role === 'user' ? 'Cliente' : AGENTS[m.agent ?? 'moderador'].name;
      return `<mensaje autor="${author}">\n${escapeTags(m.content)}\n</mensaje>`;
    })
    .join('\n');
  return `<conversacion>\n${body}\n</conversacion>`;
};

export const countUserTurns = (messages: ChatMessage[]) => messages.filter((m) => m.role === 'user').length;

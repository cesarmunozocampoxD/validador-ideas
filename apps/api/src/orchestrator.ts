import type { ChatEvent } from '@validador/shared';
import type { Repository } from './lib/db';
import type { LlmProvider, Routing } from './llm/types';

const MAX_SPEAKERS = 2;

export const normalizeSpeakers = (speakers: Routing['speakers']): Routing['speakers'] => {
  const seen = new Set<string>();
  const unique = speakers.filter((s) => !seen.has(s.agent) && seen.add(s.agent));
  return unique.length ? unique.slice(0, MAX_SPEAKERS) : [{ agent: 'moderador', focus: '' }];
};

interface TurnInput {
  conversationId: string;
  message: string;
  maxTurns: number;
  repo: Repository;
  llm: LlmProvider;
  emit: (event: ChatEvent) => Promise<void>;
  signal?: AbortSignal;
}

export const runTurn = async ({ conversationId, message, maxTurns, repo, llm, emit, signal }: TurnInput) => {
  const userMessage = repo.addMessage(conversationId, { role: 'user', agent: null, content: message });
  await emit({ type: 'user_message', message: userMessage });
  await emit({ type: 'routing' });

  const routing = await llm.route(repo.getMessages(conversationId));

  for (const { agent, focus } of normalizeSpeakers(routing.speakers)) {
    if (signal?.aborted) break;
    await emit({ type: 'agent_start', agent });
    let text = '';
    try {
      for await (const chunk of llm.streamAgent({ agent, focus, messages: repo.getMessages(conversationId), signal })) {
        text += chunk;
        await emit({ type: 'delta', agent, text: chunk });
      }
    } finally {
      // Keep whatever was already shown to the client, even if the stream broke midway.
      if (text.trim()) {
        const saved = repo.addMessage(conversationId, { role: 'agent', agent, content: text.trim() });
        await emit({ type: 'agent_end', message: saved });
      }
    }
  }

  const conversation = repo.getConversation(conversationId);
  const readyForBrief = Boolean(conversation?.readyForBrief) || routing.readyForBrief;
  repo.setReadyForBrief(conversationId, readyForBrief);
  const userTurns = repo.getMessages(conversationId).filter((m) => m.role === 'user').length;
  await emit({ type: 'status', readyForBrief, turnsLeft: Math.max(0, maxTurns - userTurns) });
};

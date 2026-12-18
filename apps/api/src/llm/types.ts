import { z } from 'zod';
import { AGENT_IDS, type AgentId, type Brief, type ChatMessage } from '@validador/shared';

export const RoutingSchema = z.object({
  speakers: z.array(
    z.object({
      agent: z.enum(AGENT_IDS),
      focus: z.string(),
    }),
  ),
  readyForBrief: z.boolean(),
});

export type Routing = z.infer<typeof RoutingSchema>;

export interface AgentTurnInput {
  agent: AgentId;
  focus: string;
  messages: ChatMessage[];
  signal?: AbortSignal;
}

export interface LlmProvider {
  route(messages: ChatMessage[]): Promise<Routing>;
  streamAgent(input: AgentTurnInput): AsyncIterable<string>;
  generateBrief(messages: ChatMessage[]): Promise<Brief>;
}

export class LlmRefusalError extends Error {
  constructor() {
    super('El modelo no pudo responder a esta solicitud.');
  }
}

import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { z } from 'zod';
import { BriefSchema, type ChatMessage } from '@validador/shared';
import type { Config } from '../config';
import { agentSystemPrompt, agentTurnInstruction, briefSystemPrompt, routingSystemPrompt } from '../agents/prompts';
import { formatTranscript } from '../agents/transcript';
import { LlmRefusalError, RoutingSchema, type LlmProvider } from './types';

type Effort = Config['EFFORT_AGENTS'];

const REFUSAL_TEXT =
  'Prefiero no responder a eso. Si quieres, sigamos con tu idea de negocio: cuéntame qué problema quieres resolver.';

export const createAnthropicProvider = (config: Config, client = new Anthropic()): LlmProvider => {
  const ctx = { consultantName: config.CONSULTANT_NAME };

  // A policy decline is retried server-side on Anthropic's recommended fallback model.
  const base = {
    model: config.ANTHROPIC_MODEL,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default' as const,
  };

  const parse = async <T extends z.ZodType>(
    schema: T,
    system: string,
    content: string,
    effort: Effort,
    maxTokens: number,
  ): Promise<z.infer<T>> => {
    const response = await client.beta.messages.parse({
      ...base,
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content }],
      output_config: { effort, format: betaZodOutputFormat(schema) },
    });
    if (response.stop_reason === 'refusal') throw new LlmRefusalError();
    if (response.parsed_output == null) {
      throw new Error(`Respuesta estructurada inválida (stop_reason: ${response.stop_reason})`);
    }
    return response.parsed_output as z.infer<T>;
  };

  return {
    route: (messages: ChatMessage[]) =>
      parse(
        RoutingSchema,
        routingSystemPrompt(ctx),
        `${formatTranscript(messages)}\n\n¿Quién del panel debe responder al último mensaje del Cliente?`,
        config.EFFORT_ROUTING,
        4000,
      ),

    async *streamAgent({ agent, focus, messages, signal }) {
      const stream = client.beta.messages.stream(
        {
          ...base,
          max_tokens: config.MAX_TOKENS_AGENT,
          system: agentSystemPrompt(agent, ctx),
          output_config: { effort: config.EFFORT_AGENTS },
          messages: [
            { role: 'user', content: `${formatTranscript(messages)}\n\n${agentTurnInstruction(agent, focus)}` },
          ],
        },
        { signal },
      );

      let wroteText = false;
      for await (const event of stream) {
        if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
          wroteText = true;
          yield event.delta.text;
        }
      }

      const final = await stream.finalMessage();
      if (final.stop_reason === 'refusal' && !wroteText) yield REFUSAL_TEXT;
    },

    generateBrief: (messages: ChatMessage[]) =>
      parse(
        BriefSchema,
        briefSystemPrompt(ctx),
        `${formatTranscript(messages)}\n\nEscribe el brief de esta conversación.`,
        config.EFFORT_BRIEF,
        16000,
      ),
  };
};

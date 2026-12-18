import type { AgentId, Brief, ChatMessage } from '@validador/shared';
import { countUserTurns } from '../agents/transcript';
import type { LlmProvider, Routing } from './types';

// Offline provider for UI work and tests: canned answers, no API key, no cost.

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const lastUserMessage = (messages: ChatMessage[]) =>
  [...messages].reverse().find((m) => m.role === 'user')?.content ?? '';

const CANNED: Record<AgentId, string> = {
  moderador:
    '¡Bienvenido al panel! *(modo demo, sin IA real)* Entiendo que quieres validar una idea de aplicación. Para orientarte mejor:\n\n1. ¿Qué problema concreto resuelve y para quién?\n2. ¿Cómo lo resuelven hoy tus clientes o tu equipo?',
  negocio:
    'Desde el punto de vista de negocio, la idea tiene potencial si el problema es **frecuente** y hoy se resuelve de forma manual. Antes de invertir, te sugiero validar con 5–10 clientes potenciales si pagarían por ella y cuánto. ¿Ya tienes clientes interesados?',
  arquitectura:
    'Técnicamente, un **MVP web** con registro de usuarios, panel de administración y notificaciones cubriría lo esencial. Las integraciones (pagos, WhatsApp, facturación) son lo que más complejidad agrega. ¿Necesitas conectarte con algún sistema que ya uses?',
  presupuesto:
    'Con lo que comentas, un MVP de este tipo suele estar entre **80,000 y 220,000 MXN**, con 6 a 12 semanas de desarrollo, más 400–4,000 MXN/mes de operación. *Es un rango orientativo.* ¿Tienes un presupuesto o fecha objetivo en mente?',
};

const pickSpeakers = (messages: ChatMessage[]): Routing['speakers'] => {
  const text = lastUserMessage(messages).toLowerCase();
  if (countUserTurns(messages) <= 1) {
    return [
      { agent: 'moderador', focus: 'Bienvenida y preguntas clave' },
      { agent: 'negocio', focus: 'Primera impresión de viabilidad' },
    ];
  }
  if (/(cost|precio|presupuesto|cu[aá]nto|inversi[oó]n|tiempo)/.test(text)) {
    return [{ agent: 'presupuesto', focus: 'Rango de inversión' }];
  }
  if (/(c[oó]mo|funcion|tecnolog|integra|app|web|m[oó]vil)/.test(text)) {
    return [{ agent: 'arquitectura', focus: 'Alcance técnico del MVP' }];
  }
  return [{ agent: 'negocio', focus: 'Viabilidad y mercado' }];
};

export const createMockProvider = (delayMs = 25): LlmProvider => ({
  async route(messages) {
    await sleep(delayMs * 10);
    return { speakers: pickSpeakers(messages), readyForBrief: countUserTurns(messages) >= 3 };
  },

  async *streamAgent({ agent, signal }) {
    for (const word of CANNED[agent].split(/(?<= )/)) {
      if (signal?.aborted) return;
      await sleep(delayMs);
      yield word;
    }
  },

  async generateBrief(messages): Promise<Brief> {
    await sleep(delayMs * 20);
    const idea = messages.find((m) => m.role === 'user')?.content ?? 'Idea sin descripción';
    return {
      title: 'Proyecto de ejemplo (modo demo)',
      summary: idea.slice(0, 280),
      problem: 'Por definir',
      targetAudience: 'Por definir',
      valueProposition: 'Por definir',
      viability: { verdict: 'media', rationale: 'Resumen generado en modo demo, sin análisis real.' },
      market: { competitors: [], opportunities: ['Validar con clientes potenciales'], businessModel: 'Por definir' },
      mvpScope: [
        { feature: 'Registro e inicio de sesión', priority: 'imprescindible' },
        { feature: 'Panel de administración', priority: 'imprescindible' },
        { feature: 'Notificaciones', priority: 'deseable' },
      ],
      architecture: {
        solutionType: 'Aplicación web',
        suggestedStack: ['React', 'Node.js', 'PostgreSQL'],
        integrations: [],
        complexity: 'media',
      },
      risks: [{ risk: 'Supuestos de mercado sin validar', mitigation: 'Entrevistas y prototipo antes de construir' }],
      budget: {
        currency: 'MXN',
        min: 80_000,
        max: 220_000,
        weeksMin: 6,
        weeksMax: 12,
        monthlyRunningCosts: '400–4,000 MXN/mes',
        assumptions: ['Alcance de MVP', 'Sin integraciones complejas'],
      },
      openQuestions: ['¿Quién es el cliente principal?', '¿Qué presupuesto se tiene contemplado?'],
      nextSteps: ['Agendar una sesión de diagnóstico'],
    };
  },
});

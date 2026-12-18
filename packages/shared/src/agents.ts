export const AGENT_IDS = ['moderador', 'negocio', 'arquitectura', 'presupuesto'] as const;

export type AgentId = (typeof AGENT_IDS)[number];

export interface AgentProfile {
  id: AgentId;
  name: string;
  role: string;
  description: string;
  color: string;
}

export const AGENTS: Record<AgentId, AgentProfile> = {
  moderador: {
    id: 'moderador',
    name: 'Moderador',
    role: 'Conduce la conversación',
    description: 'Entiende tu idea, hace las preguntas clave y da la palabra al especialista adecuado.',
    color: '#C2410C',
  },
  negocio: {
    id: 'negocio',
    name: 'Estratega de negocio',
    role: 'Viabilidad y mercado',
    description: 'Evalúa si la idea resuelve un problema real, quién pagaría por ella y qué futuro tiene.',
    color: '#0F766E',
  },
  arquitectura: {
    id: 'arquitectura',
    name: 'Arquitecto de software',
    role: 'Qué implica construirla',
    description: 'Traduce la idea a funcionalidades, tecnología, integraciones y riesgos técnicos.',
    color: '#4338CA',
  },
  presupuesto: {
    id: 'presupuesto',
    name: 'Analista de presupuesto',
    role: 'Costos y tiempos',
    description: 'Estima un rango de inversión, tiempos de desarrollo y costos mensuales de operación.',
    color: '#A16207',
  },
};

export const isAgentId = (value: unknown): value is AgentId =>
  typeof value === 'string' && (AGENT_IDS as readonly string[]).includes(value);

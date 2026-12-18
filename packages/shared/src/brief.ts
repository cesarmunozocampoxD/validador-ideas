import { z } from 'zod';

export const BriefSchema = z.object({
  title: z.string().describe('Nombre corto y descriptivo del proyecto'),
  summary: z.string().describe('Resumen de la idea en 2 o 3 frases'),
  problem: z.string().describe('Problema que resuelve'),
  targetAudience: z.string().describe('Usuarios o clientes objetivo'),
  valueProposition: z.string().describe('Por qué alguien la usaría o pagaría por ella'),
  viability: z.object({
    verdict: z.enum(['alta', 'media', 'baja']),
    rationale: z.string(),
  }),
  market: z.object({
    competitors: z.array(z.string()).describe('Alternativas o competidores conocidos; vacío si no se sabe'),
    opportunities: z.array(z.string()),
    businessModel: z.string(),
  }),
  mvpScope: z.array(
    z.object({
      feature: z.string(),
      priority: z.enum(['imprescindible', 'deseable', 'futuro']),
    }),
  ),
  architecture: z.object({
    solutionType: z.string().describe('Ej. app web, app móvil, asistente de IA, automatización'),
    suggestedStack: z.array(z.string()),
    integrations: z.array(z.string()),
    complexity: z.enum(['baja', 'media', 'alta']),
  }),
  risks: z.array(
    z.object({
      risk: z.string(),
      mitigation: z.string(),
    }),
  ),
  budget: z.object({
    currency: z.string().describe('Código ISO, p. ej. MXN'),
    min: z.number().describe('Inversión mínima estimada del desarrollo'),
    max: z.number().describe('Inversión máxima estimada del desarrollo'),
    weeksMin: z.number(),
    weeksMax: z.number(),
    monthlyRunningCosts: z.string().describe('Costos mensuales de operación estimados, en texto'),
    assumptions: z.array(z.string()),
  }),
  openQuestions: z.array(z.string()).describe('Lo que falta definir antes de una cotización formal'),
  nextSteps: z.array(z.string()),
});

export type Brief = z.infer<typeof BriefSchema>;

export const LeadSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.email().max(200),
  company: z.string().trim().max(160).optional().default(''),
  phone: z.string().trim().max(40).optional().default(''),
  consent: z.literal(true),
});

export type LeadInput = z.input<typeof LeadSchema>;
export type Lead = z.output<typeof LeadSchema>;

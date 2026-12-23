import type { Brief, Lead } from '@validador/shared';
import type { Config } from '../config';

export interface LeadNotification {
  lead: Lead;
  brief: Brief;
  conversationId: string;
}

export type Notifier = (notification: LeadNotification) => Promise<boolean>;

const money = (n: number, currency: string) =>
  new Intl.NumberFormat('es-MX', { style: 'currency', currency, maximumFractionDigits: 0 }).format(n);

export const formatBriefText = ({ lead, brief, conversationId }: LeadNotification): string => {
  const list = (items: string[]) => (items.length ? items.map((i) => `  - ${i}`).join('\n') : '  - (sin datos)');
  return `Nuevo requerimiento desde el Validador de ideas

CONTACTO
  Nombre: ${lead.name}
  Correo: ${lead.email}
  Empresa: ${lead.company || '-'}
  Teléfono: ${lead.phone || '-'}
  Conversación: ${conversationId}

${brief.title.toUpperCase()}
${brief.summary}

Problema: ${brief.problem}
Público objetivo: ${brief.targetAudience}
Propuesta de valor: ${brief.valueProposition}
Viabilidad: ${brief.viability.verdict} — ${brief.viability.rationale}

Mercado
  Modelo de negocio: ${brief.market.businessModel}
  Competencia:
${list(brief.market.competitors)}
  Oportunidades:
${list(brief.market.opportunities)}

Alcance del MVP
${list(brief.mvpScope.map((f) => `[${f.priority}] ${f.feature}`))}

Arquitectura (${brief.architecture.solutionType}, complejidad ${brief.architecture.complexity})
  Stack: ${brief.architecture.suggestedStack.join(', ') || '-'}
  Integraciones: ${brief.architecture.integrations.join(', ') || '-'}

Riesgos
${list(brief.risks.map((r) => `${r.risk} → ${r.mitigation}`))}

Presupuesto estimado
  Desarrollo: ${money(brief.budget.min, brief.budget.currency)} – ${money(brief.budget.max, brief.budget.currency)}
  Tiempo: ${brief.budget.weeksMin}–${brief.budget.weeksMax} semanas
  Operación mensual: ${brief.budget.monthlyRunningCosts}
  Supuestos:
${list(brief.budget.assumptions)}

Preguntas abiertas
${list(brief.openQuestions)}

Siguientes pasos
${list(brief.nextSteps)}
`;
};

export const createNotifier = (config: Config): Notifier => {
  const { EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, EMAILJS_PUBLIC_KEY, EMAILJS_PRIVATE_KEY } = config;
  if (!EMAILJS_SERVICE_ID || !EMAILJS_TEMPLATE_ID || !EMAILJS_PUBLIC_KEY) {
    return async ({ lead }) => {
      console.info(`[notify] Nuevo lead de ${lead.name}; correo no configurado (EMAILJS_*).`);
      return false;
    };
  }

  return async (notification) => {
    try {
      const response = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service_id: EMAILJS_SERVICE_ID,
          template_id: EMAILJS_TEMPLATE_ID,
          user_id: EMAILJS_PUBLIC_KEY,
          accessToken: EMAILJS_PRIVATE_KEY,
          // Same variables as the portfolio's contact form, so both share one EmailJS template.
          template_params: {
            name: notification.lead.name,
            email: notification.lead.email,
            subject: `Nuevo requerimiento: ${notification.brief.title}`,
            message: formatBriefText(notification),
          },
        }),
      });
      if (!response.ok) console.error(`[notify] EmailJS respondió ${response.status}: ${await response.text()}`);
      return response.ok;
    } catch (error) {
      console.error('[notify] No se pudo enviar el correo', error);
      return false;
    }
  };
};

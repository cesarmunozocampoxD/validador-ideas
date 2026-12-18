import type { Brief } from '@validador/shared';

export const formatMoney = (amount: number, currency: string) => {
  try {
    return new Intl.NumberFormat('es-MX', { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount);
  } catch {
    return `${amount.toLocaleString('es-MX')} ${currency}`;
  }
};

const list = (items: string[]) => (items.length ? items.map((i) => `- ${i}`).join('\n') : '- Por definir');

export const briefToMarkdown = (b: Brief) => `# ${b.title}

${b.summary}

**Problema:** ${b.problem}
**Público objetivo:** ${b.targetAudience}
**Propuesta de valor:** ${b.valueProposition}
**Viabilidad:** ${b.viability.verdict} — ${b.viability.rationale}

## Mercado
**Modelo de negocio:** ${b.market.businessModel}

Competencia:
${list(b.market.competitors)}

Oportunidades:
${list(b.market.opportunities)}

## Alcance del MVP
${list(b.mvpScope.map((f) => `${f.feature} (${f.priority})`))}

## Arquitectura
${b.architecture.solutionType} · complejidad ${b.architecture.complexity}
Stack: ${b.architecture.suggestedStack.join(', ') || 'Por definir'}
Integraciones: ${b.architecture.integrations.join(', ') || 'Ninguna'}

## Riesgos
${list(b.risks.map((r) => `${r.risk} → ${r.mitigation}`))}

## Presupuesto estimado
Desarrollo: ${formatMoney(b.budget.min, b.budget.currency)} – ${formatMoney(b.budget.max, b.budget.currency)}
Tiempo: ${b.budget.weeksMin}–${b.budget.weeksMax} semanas
Operación mensual: ${b.budget.monthlyRunningCosts}

Supuestos:
${list(b.budget.assumptions)}

## Preguntas abiertas
${list(b.openQuestions)}

## Siguientes pasos
${list(b.nextSteps)}
`;

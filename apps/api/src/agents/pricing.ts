// Referencia de precios que usan el Analista de presupuesto y el brief final.
// AJUSTA ESTOS VALORES a tus tarifas reales: son un punto de partida, no tus precios.

export const PRICING = {
  currency: 'MXN',
  hourlyRate: { min: 650, max: 950 },
  projectTypes: [
    { name: 'Sitio web o landing page informativa', min: 15_000, max: 45_000, weeks: '1–3' },
    { name: 'MVP de aplicación web (usuarios, panel de administración, CRUD, reportes básicos)', min: 80_000, max: 220_000, weeks: '6–12' },
    { name: 'App móvil multiplataforma (React Native) con backend', min: 150_000, max: 380_000, weeks: '8–16' },
    { name: 'Asistente o chat con IA sobre la información del negocio', min: 60_000, max: 180_000, weeks: '4–10' },
    { name: 'Agentes de IA y automatización integrada a sistemas existentes', min: 90_000, max: 260_000, weeks: '6–12' },
    { name: 'Análisis de datos, tableros y pronósticos', min: 50_000, max: 160_000, weeks: '4–8' },
    { name: 'Plataforma compleja (marketplace, pagos, múltiples roles, tiempo real)', min: 300_000, max: 900_000, weeks: '16–36' },
  ],
  monthlyCosts: [
    'Hosting y base de datos: 400–4,000 MXN/mes según tráfico',
    'Uso de modelos de IA: desde unos cientos hasta varios miles de MXN/mes según volumen de conversaciones',
    'Mantenimiento y soporte opcional: 10–20 % anual del costo del desarrollo',
    'Servicios de terceros (pagos, correo, SMS, mapas): según el proveedor',
  ],
  multipliers: [
    'Integraciones con sistemas existentes (ERP, CRM, facturación): +15 % a +40 %',
    'Diseño UX/UI a medida desde cero: +10 % a +25 %',
    'Requisitos regulatorios o de seguridad estrictos: +15 % a +30 %',
  ],
} as const;

const money = (n: number) => n.toLocaleString('es-MX');

export const pricingGuide = (): string =>
  [
    `Moneda: ${PRICING.currency}. Tarifa por hora de referencia: ${money(PRICING.hourlyRate.min)}–${money(PRICING.hourlyRate.max)}.`,
    'Rangos típicos de desarrollo:',
    ...PRICING.projectTypes.map((p) => `- ${p.name}: ${money(p.min)}–${money(p.max)} (${p.weeks} semanas)`),
    'Costos mensuales de operación:',
    ...PRICING.monthlyCosts.map((c) => `- ${c}`),
    'Factores que suben el costo:',
    ...PRICING.multipliers.map((m) => `- ${m}`),
  ].join('\n');

import type { ReactNode } from 'react';
import { Box, Chip, Stack, Typography } from '@mui/material';
import type { Brief } from '@validador/shared';
import { formatMoney } from '../lib/format';

const VERDICT_COLOR = { alta: 'success', media: 'warning', baja: 'error' } as const;
const PRIORITY_COLOR = { imprescindible: 'primary', deseable: 'default', futuro: 'default' } as const;

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <Box component="section" sx={{ borderTop: '1px solid', borderColor: 'divider', pt: 2.5 }}>
    <Typography variant="overline" color="text.secondary" component="h3">
      {title}
    </Typography>
    <Box sx={{ mt: 1 }}>{children}</Box>
  </Box>
);

const Bullets = ({ items, empty = 'Por definir' }: { items: string[]; empty?: string }) => (
  <Box component="ul" sx={{ m: 0, pl: 2.5, '& li': { my: 0.5 } }}>
    {(items.length ? items : [empty]).map((item) => (
      <Typography component="li" variant="body2" key={item}>
        {item}
      </Typography>
    ))}
  </Box>
);

const Field = ({ label, value }: { label: string; value: string }) => (
  <Box>
    <Typography variant="body2" sx={{ fontWeight: 600 }}>
      {label}
    </Typography>
    <Typography variant="body2" color="text.secondary">
      {value}
    </Typography>
  </Box>
);

const BriefView = ({ brief }: { brief: Brief }) => (
  <Stack spacing={3}>
    <Box>
      <Typography variant="h3" component="h2">
        {brief.title}
      </Typography>
      <Typography color="text.secondary" sx={{ mt: 1 }}>
        {brief.summary}
      </Typography>
    </Box>

    <Box
      sx={{
        p: 2.5,
        borderRadius: '16px',
        bgcolor: 'background.accentSoft',
        display: 'grid',
        gap: 2,
        gridTemplateColumns: { xs: '1fr', sm: '1.4fr 1fr' },
        alignItems: 'center',
      }}
    >
      <Box>
        <Typography variant="overline" color="text.secondary" component="p">
          Inversión estimada de desarrollo ({brief.budget.currency})
        </Typography>
        <Typography sx={{ fontFamily: (t) => t.typography.fontFamilySerif, fontSize: { xs: '1.6rem', sm: '2rem' }, lineHeight: 1.2 }}>
          {formatMoney(brief.budget.min, brief.budget.currency)} – {formatMoney(brief.budget.max, brief.budget.currency)}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {brief.budget.weeksMin}–{brief.budget.weeksMax} semanas · Operación: {brief.budget.monthlyRunningCosts}
        </Typography>
      </Box>
      <Box>
        <Typography variant="overline" color="text.secondary" component="p">
          Viabilidad
        </Typography>
        <Chip label={brief.viability.verdict.toUpperCase()} color={VERDICT_COLOR[brief.viability.verdict]} size="small" sx={{ mt: 0.5 }} />
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          {brief.viability.rationale}
        </Typography>
      </Box>
    </Box>

    <Section title="La idea">
      <Stack spacing={1.5}>
        <Field label="Problema" value={brief.problem} />
        <Field label="Público objetivo" value={brief.targetAudience} />
        <Field label="Propuesta de valor" value={brief.valueProposition} />
      </Stack>
    </Section>

    <Section title="Mercado">
      <Field label="Modelo de negocio" value={brief.market.businessModel} />
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, mt: 1.5 }}>
        <Box>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            Alternativas y competencia
          </Typography>
          <Bullets items={brief.market.competitors} empty="Por investigar" />
        </Box>
        <Box>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            Oportunidades
          </Typography>
          <Bullets items={brief.market.opportunities} />
        </Box>
      </Box>
    </Section>

    <Section title="Alcance del MVP">
      <Stack spacing={1}>
        {brief.mvpScope.map((f) => (
          <Stack key={f.feature} direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
            <Chip label={f.priority} size="small" color={PRIORITY_COLOR[f.priority]} variant={f.priority === 'imprescindible' ? 'filled' : 'outlined'} sx={{ minWidth: 112 }} />
            <Typography variant="body2">{f.feature}</Typography>
          </Stack>
        ))}
      </Stack>
    </Section>

    <Section title="Arquitectura">
      <Typography variant="body2">
        {brief.architecture.solutionType} · complejidad <strong>{brief.architecture.complexity}</strong>
      </Typography>
      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1, mt: 1.5 }}>
        {brief.architecture.suggestedStack.map((tech) => (
          <Chip key={tech} label={tech} size="small" variant="outlined" />
        ))}
      </Stack>
      {brief.architecture.integrations.length > 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
          Integraciones: {brief.architecture.integrations.join(', ')}
        </Typography>
      )}
    </Section>

    <Section title="Riesgos">
      <Stack spacing={1.25}>
        {brief.risks.map((r) => (
          <Field key={r.risk} label={r.risk} value={`Mitigación: ${r.mitigation}`} />
        ))}
      </Stack>
    </Section>

    <Section title="Supuestos del presupuesto">
      <Bullets items={brief.budget.assumptions} />
    </Section>

    <Section title="Por definir">
      <Bullets items={brief.openQuestions} empty="Nada pendiente" />
    </Section>

    <Section title="Siguientes pasos">
      <Bullets items={brief.nextSteps} />
    </Section>
  </Stack>
);

export default BriefView;

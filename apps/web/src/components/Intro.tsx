import { useRef, useState } from 'react';
import { Box, Chip, Container, Stack, Typography } from '@mui/material';
import { AGENTS, AGENT_IDS } from '@validador/shared';
import { CONSULTANT_NAME } from '../config';
import AgentAvatar from './AgentAvatar';
import Composer from './Composer';
import Turnstile, { type TurnstileHandle } from './Turnstile';

const EXAMPLES = [
  'Quiero una app para que los clientes de mi barbería agenden citas y paguen en línea.',
  'Tengo una ferretería y quiero un asistente que conteste por WhatsApp sobre precios y existencias.',
  'Una plataforma que conecte a dueños de mascotas con paseadores verificados en mi ciudad.',
  'Automatizar la captura de facturas de proveedores en mi despacho contable.',
];

const STEPS = [
  { title: 'Cuéntanos tu idea', text: 'Descríbela con tus palabras: qué problema resuelve y para quién.' },
  { title: 'Conversa con el panel', text: 'Cuatro agentes de IA analizan viabilidad, tecnología y costos, y te hacen las preguntas clave.' },
  { title: 'Recibe tu resumen', text: `Obtén un brief con alcance, riesgos y presupuesto estimado, y envíalo a ${CONSULTANT_NAME} si quieres avanzar.` },
];

interface Props {
  onStart: (text: string, captchaToken?: string) => void;
  disabled: boolean;
  error: string | null;
  turnstileSiteKey: string | null;
}

const Intro = ({ onStart, disabled, error, turnstileSiteKey }: Props) => {
  const turnstileRef = useRef<TurnstileHandle>(null);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaUnavailable, setCaptchaUnavailable] = useState(false);
  const waitingCaptcha = Boolean(turnstileSiteKey) && !captchaToken;
  const blocked = disabled || waitingCaptcha;

  const start = (text: string) => {
    if (blocked) return;
    onStart(text, captchaToken ?? undefined);
    // Tokens are single-use: ask for a fresh one in case this attempt fails and the visitor retries.
    turnstileRef.current?.reset();
  };

  const onToken = (token: string | null) => {
    setCaptchaToken(token);
    if (token) setCaptchaUnavailable(false);
  };

  return (
    <Box component="main" sx={{ flex: 1 }}>
      <Container maxWidth="md" sx={{ pt: { xs: 6, md: 10 }, pb: 6 }}>
        <Typography variant="overline" color="primary" component="p">
          Validador de ideas · Panel de IA
        </Typography>
        <Typography variant="h1" sx={{ mt: 1.5 }}>
          ¿Tu idea de aplicación tiene futuro?
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 2.5, fontSize: { md: '1.15rem' }, maxWidth: 640 }}>
          Platica con un panel de agentes de IA que evalúa si tu idea es viable, qué implica construirla y cuánto podría
          costar. Todo lo que necesitas saber antes de hablar con un desarrollador.
        </Typography>

        <Box sx={{ mt: 5 }}>
          <Composer
            onSend={start}
            disabled={blocked}
            minRows={3}
            autoFocus
            placeholder="Ej. Quiero una app para que mis clientes hagan pedidos y les avise cuándo están listos…"
          />
          {turnstileSiteKey && (
            <Turnstile
              ref={turnstileRef}
              siteKey={turnstileSiteKey}
              onToken={onToken}
              onUnavailable={() => setCaptchaUnavailable(true)}
            />
          )}
          {waitingCaptcha && (
            <Typography variant="caption" color={captchaUnavailable ? 'error' : 'text.secondary'} component="p" sx={{ mt: 1 }} role="status">
              {captchaUnavailable
                ? 'No pudimos cargar la verificación anti-robots. Revisa tu conexión o desactiva el bloqueador y recarga la página.'
                : 'Verificando que no eres un robot…'}
            </Typography>
          )}
          {error && (
            <Typography color="error" variant="body2" sx={{ mt: 1 }} role="alert">
              {error}
            </Typography>
          )}
          <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1, mt: 2 }}>
            {EXAMPLES.map((example) => (
              <Chip
                key={example}
                label={example}
                variant="outlined"
                onClick={() => start(example)}
                disabled={blocked}
                sx={{ maxWidth: '100%', height: 'auto', py: 0.75, '& .MuiChip-label': { whiteSpace: 'normal' } }}
              />
            ))}
          </Stack>
        </Box>
      </Container>

      <Box sx={{ bgcolor: 'background.subtle', borderBlock: '1px solid', borderColor: 'divider', py: { xs: 6, md: 8 } }}>
        <Container maxWidth="lg">
          <Typography variant="overline" color="text.secondary" component="p">
            El panel
          </Typography>
          <Typography variant="h2" sx={{ mt: 1, mb: 4 }}>
            Cuatro especialistas, una conversación
          </Typography>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: 'repeat(4, 1fr)' } }}>
            {AGENT_IDS.map((id) => (
              <Box key={id} sx={{ p: 3, borderRadius: '16px', bgcolor: 'background.paper', border: '1px solid', borderColor: 'divider' }}>
                <AgentAvatar agent={id} size={44} />
                <Typography variant="h6" component="h3" sx={{ mt: 2 }}>
                  {AGENTS[id].name}
                </Typography>
                <Typography variant="body2" sx={{ color: AGENTS[id].color, fontWeight: 500 }}>
                  {AGENTS[id].role}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                  {AGENTS[id].description}
                </Typography>
              </Box>
            ))}
          </Box>
        </Container>
      </Box>

      <Container maxWidth="lg" sx={{ py: { xs: 6, md: 8 } }}>
        <Box component="ol" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 4, gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' } }}>
          {STEPS.map((step, index) => (
            <Box component="li" key={step.title} sx={{ borderTop: '1px solid', borderColor: 'divider', pt: 3 }}>
              <Typography sx={{ fontFamily: (t) => t.typography.fontFamilyMono, color: 'primary.main', fontSize: '0.875rem' }}>
                {String(index + 1).padStart(2, '0')}
              </Typography>
              <Typography variant="h4" component="h3" sx={{ mt: 1 }}>
                {step.title}
              </Typography>
              <Typography color="text.secondary" sx={{ mt: 1 }}>
                {step.text}
              </Typography>
            </Box>
          ))}
        </Box>
        <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 6 }}>
          Las respuestas las genera IA y son orientativas. No compartas contraseñas ni datos sensibles. La cotización formal
          la hace {CONSULTANT_NAME} después de una sesión de diagnóstico.
        </Typography>
      </Container>
    </Box>
  );
};

export default Intro;

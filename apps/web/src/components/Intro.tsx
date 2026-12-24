import { useState } from 'react';
import { Alert, Box, Button, Chip, Container, Stack, Typography } from '@mui/material';
import { AGENTS, AGENT_IDS } from '@validador/shared';
import { CONSULTANT_NAME } from '../config';
import { describeExhausted, describeRemaining, isExhausted } from '../lib/quota';
import type { Session } from '../lib/useSession';
import AgentAvatar from './AgentAvatar';
import Composer from './Composer';
import SignIn from './SignIn';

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
  session: Session;
  onStart: (text: string) => void;
  disabled: boolean;
  error: string | null;
  /** An idea the server did not accept, offered again in the composer. */
  unsent: string;
}

const Intro = ({ session, onStart, disabled, error, unsent }: Props) => {
  const [example, setExample] = useState('');
  const signedIn = Boolean(session.user);
  const exhausted = isExhausted(session.quota);
  const remaining = describeRemaining(session.quota);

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
            onSend={onStart}
            disabled={disabled || !signedIn}
            blocked={exhausted}
            seed={example || unsent}
            minRows={3}
            autoFocus
            placeholder="Ej. Quiero una app para que mis clientes hagan pedidos y les avise cuándo están listos…"
          />
          {exhausted && session.quota ? (
            <Alert severity="info" sx={{ mt: 2 }}>
              {describeExhausted(session.quota)}
            </Alert>
          ) : (
            <>
              {error && (
                <Typography color="error" variant="body2" sx={{ mt: 1 }} role="alert">
                  {error}
                </Typography>
              )}
              {remaining && (
                <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
                  {remaining}
                </Typography>
              )}
            </>
          )}
          {!signedIn && (
            <Box sx={{ mt: 2 }}>
              {session.ready ? (
                <SignIn
                  session={session}
                  reason={session.expired ? 'Tu sesión terminó. Inicia sesión de nuevo para continuar.' : 'Inicia sesión para enviar tu idea al panel.'}
                />
              ) : (
                session.error && (
                  <Alert severity="error" action={<Button onClick={session.reload}>Reintentar</Button>}>
                    {session.error}
                  </Alert>
                )
              )}
            </Box>
          )}
          <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1, mt: 2 }}>
            {EXAMPLES.map((item) => (
              <Chip
                key={item}
                label={item}
                variant="outlined"
                // Without a session the example only fills the box, so it is there once the visitor signs in.
                onClick={() => (signedIn ? onStart(item) : setExample(item))}
                disabled={disabled || exhausted}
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
          Las respuestas las genera IA y son orientativas. No compartas contraseñas ni datos sensibles. Al iniciar sesión
          se guardan tu nombre y tu correo de Google para identificarte y limitar el uso del panel; tu resumen y tus datos
          de contacto se envían a {CONSULTANT_NAME} solo si tú lo decides al final. La cotización formal la hace{' '}
          {CONSULTANT_NAME} después de una sesión de diagnóstico.
        </Typography>
      </Container>
    </Box>
  );
};

export default Intro;

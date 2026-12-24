import { useState, type FormEvent } from 'react';
import { Alert, Box, Button, Checkbox, FormControlLabel, Stack, TextField, Typography } from '@mui/material';
import Send from '@mui/icons-material/Send';
import type { SessionUser } from '@validador/shared';
import { CONSULTANT_NAME } from '../config';
import { sendLead } from '../lib/api';

interface Props {
  conversationId: string;
  /** The signed-in account: its name and email are a starting point the visitor can change. */
  user: SessionUser | null;
  onSent: () => void;
}

const LeadForm = ({ conversationId, user, onSent }: Props) => {
  const [form, setForm] = useState({ name: user?.name ?? '', email: user?.email ?? '', company: '', phone: '' });
  const [consent, setConsent] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (field: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [field]: e.target.value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!consent) return;
    setSending(true);
    setError(null);
    try {
      await sendLead(conversationId, { ...form, consent: true });
      onSent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo enviar.');
    } finally {
      setSending(false);
    }
  };

  return (
    <Box component="form" onSubmit={submit} sx={{ p: { xs: 2.5, sm: 3 }, borderRadius: '16px', border: '1px solid', borderColor: 'divider', bgcolor: 'background.subtle' }}>
      <Typography variant="h4" component="h2">
        ¿Quieres hacerla realidad?
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1, mb: 2.5 }}>
        Envía este resumen a {CONSULTANT_NAME}. Lo revisará y te contactará para agendar una sesión de diagnóstico y
        preparar una propuesta formal.
      </Typography>
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
        <TextField label="Nombre" required value={form.name} onChange={update('name')} autoComplete="name" slotProps={{ htmlInput: { maxLength: 120 } }} />
        <TextField label="Correo electrónico" type="email" required value={form.email} onChange={update('email')} autoComplete="email" slotProps={{ htmlInput: { maxLength: 200 } }} />
        <TextField label="Empresa (opcional)" value={form.company} onChange={update('company')} autoComplete="organization" slotProps={{ htmlInput: { maxLength: 160 } }} />
        <TextField label="Teléfono (opcional)" value={form.phone} onChange={update('phone')} autoComplete="tel" slotProps={{ htmlInput: { maxLength: 40 } }} />
      </Box>
      <FormControlLabel
        sx={{ mt: 1.5, alignItems: 'flex-start', '& .MuiCheckbox-root': { pt: 0.5 } }}
        control={<Checkbox checked={consent} onChange={(e) => setConsent(e.target.checked)} />}
        label={
          <Typography variant="body2" color="text.secondary">
            Acepto que {CONSULTANT_NAME} reciba este resumen y mis datos para contactarme sobre mi proyecto.
          </Typography>
        }
      />
      {error && (
        <Alert severity="error" sx={{ mt: 1.5 }}>
          {error}
        </Alert>
      )}
      <Stack direction="row" sx={{ justifyContent: 'flex-end', mt: 2 }}>
        <Button type="submit" variant="contained" size="large" endIcon={<Send />} disabled={!consent || sending}>
          {sending ? 'Enviando…' : `Enviar a ${CONSULTANT_NAME.split(' ')[0]}`}
        </Button>
      </Stack>
    </Box>
  );
};

export default LeadForm;

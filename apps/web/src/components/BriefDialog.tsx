import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  LinearProgress,
  Stack,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import Close from '@mui/icons-material/Close';
import ContentCopy from '@mui/icons-material/ContentCopy';
import CheckCircleOutline from '@mui/icons-material/CheckCircleOutlineOutlined';
import type { Brief, SessionUser } from '@validador/shared';
import { CONSULTANT_NAME, PORTFOLIO_URL } from '../config';
import { generateBrief } from '../lib/api';
import { briefToMarkdown } from '../lib/format';
import BriefView from './BriefView';
import LeadForm from './LeadForm';

interface Props {
  open: boolean;
  onClose: () => void;
  conversationId: string | null;
  messageCount: number;
  hasLead: boolean;
  user: SessionUser | null;
  onLeadSent: () => void;
}

const BriefDialog = ({ open, onClose, conversationId, messageCount, hasLead, user, onLeadSent }: Props) => {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const [result, setResult] = useState<{ brief: Brief; messageCount: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    if (!conversationId) return;
    setLoading(true);
    setError(null);
    try {
      const brief = await generateBrief(conversationId);
      setResult({ brief, messageCount });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo generar el resumen.');
    } finally {
      setLoading(false);
    }
  }, [conversationId, messageCount]);

  useEffect(() => {
    if (open && !loading && result?.messageCount !== messageCount) void load();
    // Regenerate only when the dialog opens on a conversation that changed since the last brief.
  }, [open]);

  useEffect(() => {
    if (!conversationId) setResult(null);
  }, [conversationId]);

  const copy = async () => {
    if (!result) return;
    await navigator.clipboard.writeText(briefToMarkdown(result.brief));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Dialog open={open} onClose={onClose} fullScreen={fullScreen} maxWidth="md" fullWidth scroll="paper" aria-labelledby="brief-title">
      <DialogTitle id="brief-title" sx={{ pr: 7 }}>
        <Typography variant="overline" color="primary" component="span" sx={{ display: 'block' }}>
          Resumen de tu idea
        </Typography>
        <IconButton aria-label="Cerrar" onClick={onClose} sx={{ position: 'absolute', right: 12, top: 12 }}>
          <Close />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers>
        {loading && (
          <Box sx={{ py: 6, textAlign: 'center' }}>
            <Typography color="text.secondary" sx={{ mb: 2 }}>
              El panel está redactando tu resumen. Puede tardar unos segundos…
            </Typography>
            <LinearProgress sx={{ maxWidth: 320, mx: 'auto', borderRadius: 1 }} />
          </Box>
        )}
        {error && !loading && (
          <Alert severity="error" action={<Button onClick={load}>Reintentar</Button>}>
            {error}
          </Alert>
        )}
        {result && !loading && (
          <Stack spacing={4}>
            <BriefView brief={result.brief} />
            <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
              <Button variant="outlined" startIcon={copied ? <CheckCircleOutline /> : <ContentCopy />} onClick={copy}>
                {copied ? 'Copiado' : 'Copiar resumen'}
              </Button>
            </Stack>
            <Typography variant="caption" color="text.secondary">
              Estimación orientativa generada por IA a partir de la conversación. La cotización formal la hace {CONSULTANT_NAME} tras
              una sesión de diagnóstico.
            </Typography>
            {hasLead ? (
              <Alert severity="success" icon={<CheckCircleOutline />}>
                ¡Listo! {CONSULTANT_NAME} recibió tu resumen y te contactará pronto. Mientras tanto, puedes conocer más de su
                trabajo en <a href={PORTFOLIO_URL}>su portafolio</a>.
              </Alert>
            ) : (
              conversationId && <LeadForm conversationId={conversationId} user={user} onSent={onLeadSent} />
            )}
          </Stack>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default BriefDialog;

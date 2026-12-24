import { Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle } from '@mui/material';
import type { ConversationQuota } from '@validador/shared';
import { describeExhausted, isExhausted } from '../lib/quota';

interface Props {
  open: boolean;
  quota: ConversationQuota | null;
  onCancel: () => void;
  onConfirm: () => void;
}

const leftover = (remaining: number | null | undefined) => {
  if (remaining == null) return '';
  return remaining === 1
    ? ' Te queda 1 conversación disponible hoy: la idea nueva la usará.'
    : ` Te quedan ${remaining} conversaciones disponibles hoy.`;
};

/** Asked before leaving the current conversation: a new idea uses up one of the day's conversations. */
const NewIdeaDialog = ({ open, quota, onCancel, onConfirm }: Props) => {
  const exhausted = isExhausted(quota);
  return (
    <Dialog open={open} onClose={onCancel} maxWidth="xs" fullWidth aria-labelledby="new-idea-title" aria-describedby="new-idea-text">
      <DialogTitle id="new-idea-title">{exhausted ? 'Hoy ya no puedes empezar otra idea' : '¿Empezar con una idea nueva?'}</DialogTitle>
      <DialogContent>
        <DialogContentText id="new-idea-text">
          {exhausted && quota
            ? `${describeExhausted(quota)} Mientras tanto puedes seguir con esta conversación.`
            : `La conversación actual se cerrará.${leftover(quota?.remaining)}`}
        </DialogContentText>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        {exhausted ? (
          <Button variant="contained" onClick={onCancel}>
            Entendido
          </Button>
        ) : (
          <>
            <Button onClick={onCancel}>Cancelar</Button>
            <Button variant="contained" onClick={onConfirm}>
              Empezar idea nueva
            </Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  );
};

export default NewIdeaDialog;

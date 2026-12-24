import { useEffect, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Box, IconButton, InputAdornment, TextField, Typography } from '@mui/material';
import ArrowUpward from '@mui/icons-material/ArrowUpward';
import { LIMITS } from '@validador/shared';

interface Props {
  onSend: (text: string) => void;
  disabled?: boolean;
  placeholder?: string;
  minRows?: number;
  autoFocus?: boolean;
  /** Text to put in the box whenever it changes: an example, or a message that could not be sent. */
  seed?: string;
}

const Composer = ({ onSend, disabled = false, placeholder = 'Escribe tu mensaje…', minRows = 1, autoFocus = false, seed = '' }: Props) => {
  const [value, setValue] = useState(seed);

  useEffect(() => {
    if (seed) setValue(seed);
  }, [seed]);

  const trimmed = value.trim();
  const nearLimit = value.length > LIMITS.maxMessageChars * 0.85;

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (!trimmed || disabled) return;
    onSend(trimmed);
    setValue('');
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <Box component="form" onSubmit={submit}>
      <TextField
        fullWidth
        multiline
        minRows={minRows}
        maxRows={8}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        autoFocus={autoFocus}
        slotProps={{
          htmlInput: { maxLength: LIMITS.maxMessageChars, 'aria-label': 'Mensaje para el panel' },
          input: {
            sx: { alignItems: 'flex-end', pr: 1, fontSize: '1rem' },
            endAdornment: (
              <InputAdornment position="end" sx={{ alignSelf: 'flex-end', mb: 0.75 }}>
                <IconButton
                  type="submit"
                  aria-label="Enviar"
                  disabled={!trimmed || disabled}
                  sx={{
                    bgcolor: 'primary.main',
                    color: 'primary.contrastText',
                    '&:hover': { bgcolor: 'primary.dark' },
                    '&.Mui-disabled': { bgcolor: 'action.disabledBackground' },
                  }}
                >
                  <ArrowUpward fontSize="small" />
                </IconButton>
              </InputAdornment>
            ),
          },
        }}
      />
      {nearLimit && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', textAlign: 'right', mt: 0.5 }}>
          {value.length}/{LIMITS.maxMessageChars}
        </Typography>
      )}
    </Box>
  );
};

export default Composer;

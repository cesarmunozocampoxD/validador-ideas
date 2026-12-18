import { AppBar, Box, Button, IconButton, Link, Stack, Toolbar, Tooltip, Typography, type PaletteMode } from '@mui/material';
import DarkModeOutlined from '@mui/icons-material/DarkModeOutlined';
import LightModeOutlined from '@mui/icons-material/LightModeOutlined';
import AddCommentOutlined from '@mui/icons-material/AddCommentOutlined';
import { CONSULTANT_NAME, PORTFOLIO_URL } from '../config';

interface Props {
  mode: PaletteMode;
  onToggleMode: () => void;
  onReset?: () => void;
}

const AppHeader = ({ mode, onToggleMode, onReset }: Props) => (
  <AppBar position="sticky" elevation={0} color="inherit" sx={{ bgcolor: 'background.default', borderBottom: '1px solid', borderColor: 'divider' }}>
    <Toolbar sx={{ gap: 2, minHeight: { xs: 60, md: 68 } }}>
      <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', flex: 1, minWidth: 0 }}>
        <Box component="img" src="/favicon.svg" alt="" sx={{ width: 28, height: 28 }} />
        <Box sx={{ minWidth: 0 }}>
          <Typography noWrap sx={{ fontFamily: (t) => t.typography.fontFamilySerif, fontSize: '1.2rem', lineHeight: 1.1 }}>Validador de ideas</Typography>
          <Link href={PORTFOLIO_URL} underline="hover" color="text.secondary" sx={{ fontSize: '0.78rem', display: { xs: 'none', sm: 'inline' } }}>
            por {CONSULTANT_NAME}
          </Link>
        </Box>
      </Stack>
      {onReset && (
        <Button variant="outlined" size="small" startIcon={<AddCommentOutlined />} onClick={onReset}>
          Nueva idea
        </Button>
      )}
      <Tooltip title={mode === 'light' ? 'Modo oscuro' : 'Modo claro'}>
        <IconButton onClick={onToggleMode} aria-label="Cambiar tema">
          {mode === 'light' ? <DarkModeOutlined /> : <LightModeOutlined />}
        </IconButton>
      </Tooltip>
    </Toolbar>
  </AppBar>
);

export default AppHeader;

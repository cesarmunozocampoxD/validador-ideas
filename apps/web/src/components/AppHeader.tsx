import { useState } from 'react';
import {
  AppBar,
  Avatar,
  Box,
  Button,
  ButtonBase,
  Divider,
  IconButton,
  Link,
  ListItemIcon,
  Menu,
  MenuItem,
  Stack,
  Toolbar,
  Tooltip,
  Typography,
  type PaletteMode,
} from '@mui/material';
import DarkModeOutlined from '@mui/icons-material/DarkModeOutlined';
import LightModeOutlined from '@mui/icons-material/LightModeOutlined';
import AddCommentOutlined from '@mui/icons-material/AddCommentOutlined';
import Logout from '@mui/icons-material/Logout';
import type { ConversationQuota, SessionUser } from '@validador/shared';
import { CONSULTANT_NAME, PORTFOLIO_URL } from '../config';
import { describeRemaining } from '../lib/quota';

interface Props {
  mode: PaletteMode;
  onToggleMode: () => void;
  onReset?: () => void;
  user: SessionUser | null;
  quota: ConversationQuota | null;
  onSignOut: () => void;
}

const AccountMenu = ({ user, quota, onSignOut }: { user: SessionUser; quota: ConversationQuota | null; onSignOut: () => void }) => {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = () => setAnchor(null);
  const remaining = describeRemaining(quota);

  return (
    <>
      <Tooltip title="Tu cuenta">
        <ButtonBase
          onClick={(event) => setAnchor(event.currentTarget)}
          aria-label={`Cuenta de ${user.name}`}
          aria-haspopup="menu"
          aria-expanded={Boolean(anchor)}
          sx={{ borderRadius: 999, gap: 1, p: 0.5, pr: { md: 1.5 } }}
        >
          <Avatar sx={{ width: 32, height: 32, fontSize: '0.9rem', fontWeight: 600, bgcolor: 'background.accentSoft', color: 'primary.main' }}>
            {user.name.trim().charAt(0).toUpperCase()}
          </Avatar>
          <Typography noWrap sx={{ display: { xs: 'none', md: 'block' }, fontSize: '0.875rem', fontWeight: 500, maxWidth: 160 }}>
            {user.name.trim().split(/\s+/)[0]}
          </Typography>
        </ButtonBase>
      </Tooltip>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={close} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
        <Box sx={{ px: 2, pt: 0.5, pb: 1.5, maxWidth: 280 }}>
          <Typography noWrap sx={{ fontWeight: 600 }}>
            {user.name}
          </Typography>
          <Typography noWrap variant="body2" color="text.secondary">
            {user.email}
          </Typography>
          {remaining && (
            <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
              {remaining}
            </Typography>
          )}
        </Box>
        <Divider />
        <MenuItem
          onClick={() => {
            close();
            onSignOut();
          }}
          sx={{ mt: 0.5 }}
        >
          <ListItemIcon>
            <Logout fontSize="small" />
          </ListItemIcon>
          Cerrar sesión
        </MenuItem>
      </Menu>
    </>
  );
};

const AppHeader = ({ mode, onToggleMode, onReset, user, quota, onSignOut }: Props) => (
  <AppBar position="sticky" elevation={0} color="inherit" sx={{ bgcolor: 'background.default', borderBottom: '1px solid', borderColor: 'divider' }}>
    <Toolbar sx={{ gap: { xs: 1, sm: 2 }, minHeight: { xs: 60, md: 68 } }}>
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
        <>
          <Button variant="outlined" size="small" startIcon={<AddCommentOutlined />} onClick={onReset} sx={{ display: { xs: 'none', sm: 'inline-flex' } }}>
            Nueva idea
          </Button>
          {/* On a phone the account button needs the room the label takes. */}
          <Tooltip title="Nueva idea">
            <IconButton onClick={onReset} aria-label="Nueva idea" sx={{ display: { sm: 'none' } }}>
              <AddCommentOutlined />
            </IconButton>
          </Tooltip>
        </>
      )}
      <Tooltip title={mode === 'light' ? 'Modo oscuro' : 'Modo claro'}>
        <IconButton onClick={onToggleMode} aria-label="Cambiar tema">
          {mode === 'light' ? <DarkModeOutlined /> : <LightModeOutlined />}
        </IconButton>
      </Tooltip>
      {user && <AccountMenu user={user} quota={quota} onSignOut={onSignOut} />}
    </Toolbar>
  </AppBar>
);

export default AppHeader;

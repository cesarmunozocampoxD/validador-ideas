import { Avatar } from '@mui/material';
import ForumOutlined from '@mui/icons-material/ForumOutlined';
import TrendingUp from '@mui/icons-material/TrendingUp';
import AccountTreeOutlined from '@mui/icons-material/AccountTreeOutlined';
import PaymentsOutlined from '@mui/icons-material/PaymentsOutlined';
import { AGENTS, type AgentId } from '@validador/shared';

const ICONS = {
  moderador: ForumOutlined,
  negocio: TrendingUp,
  arquitectura: AccountTreeOutlined,
  presupuesto: PaymentsOutlined,
} satisfies Record<AgentId, unknown>;

interface Props {
  agent: AgentId;
  size?: number;
  active?: boolean;
}

const AgentAvatar = ({ agent, size = 36, active = false }: Props) => {
  const Icon = ICONS[agent];
  const color = AGENTS[agent].color;
  return (
    <Avatar
      aria-hidden
      sx={{
        width: size,
        height: size,
        bgcolor: `${color}1A`,
        color,
        border: '1.5px solid',
        borderColor: active ? color : 'transparent',
        boxShadow: active ? `0 0 0 4px ${color}22` : 'none',
        transition: 'box-shadow .2s, border-color .2s',
      }}
    >
      <Icon sx={{ fontSize: size * 0.55 }} />
    </Avatar>
  );
};

export default AgentAvatar;

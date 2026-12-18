import { Box } from '@mui/material';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const Markdown = ({ children }: { children: string }) => (
  <Box
    sx={{
      fontSize: '0.98rem',
      lineHeight: 1.65,
      overflowWrap: 'anywhere',
      '& > :first-of-type': { mt: 0 },
      '& > :last-child': { mb: 0 },
      '& p': { my: 1 },
      '& ul, & ol': { my: 1, pl: 3 },
      '& li': { my: 0.25 },
      '& strong': { fontWeight: 600 },
      '& h1, & h2, & h3, & h4': { fontSize: '1rem', fontWeight: 600, mt: 2, mb: 0.5 },
      '& code': { fontFamily: (t) => t.typography.fontFamilyMono, fontSize: '0.875em', bgcolor: 'background.subtle', px: 0.5, borderRadius: 1 },
      '& table': { borderCollapse: 'collapse', my: 1, fontSize: '0.9rem' },
      '& th, & td': { border: '1px solid', borderColor: 'divider', px: 1, py: 0.5, textAlign: 'left' },
    }}
  >
    <ReactMarkdown remarkPlugins={[remarkGfm]}>{children}</ReactMarkdown>
  </Box>
);

export default Markdown;

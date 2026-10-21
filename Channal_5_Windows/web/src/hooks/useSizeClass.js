import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

/* T6 size classes：compact <600 / medium <840 / expanded >=840（断点 token 见 theme.js BREAKPOINTS） */
export function useSizeClass() {
  const theme = useTheme();
  const medium = useMediaQuery(theme.breakpoints.down('md'));
  const compact = useMediaQuery(theme.breakpoints.down('sm'));
  if (compact) return 'compact';
  if (medium) return 'medium';
  return 'expanded';
}
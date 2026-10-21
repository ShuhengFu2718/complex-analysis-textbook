import React, { useState } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import SchoolIcon from '@mui/icons-material/School';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import FunctionsIcon from '@mui/icons-material/Functions';
import { useCourse } from '../course-store.jsx';
import { COPY } from '../content/copy.js';
import { RADIUS } from '../theme.js';

/* 三条学习起点（依据学习者的不同基础设定；不含任何教学方式选项） */
const ENTRIES = [
  { key: 'logic', icon: <MenuBookIcon color="primary" />, title: COPY.guide.entryLogic.title, desc: COPY.guide.entryLogic.desc },
  { key: 'lean', icon: <SchoolIcon color="primary" />, title: COPY.guide.entryLean.title, desc: COPY.guide.entryLean.desc },
  { key: 'direct', icon: <FunctionsIcon color="primary" />, title: COPY.guide.entryDirect.title, desc: COPY.guide.entryDirect.desc }
];

/* 学习起点选择屏（v1.5）：入口依据学习基础设定，不依据教学方式 */
export function LearningEntrySelect() {
  const { setLearningEntry } = useCourse();
  const [busy, setBusy] = useState(null);
  const [warn, setWarn] = useState(null);

  const pick = entry => {
    if (busy) return;
    setBusy(entry.key);
    setWarn(null);
    Promise.resolve(setLearningEntry(entry.key))
      .catch(() => setWarn(COPY.guide.entrySaveFailed))
      .finally(() => setBusy(null));
  };

  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: 'background.default', p: 2 }}>
      <Paper variant="outlined" sx={{ maxWidth: 680, width: '100%', p: { xs: 2.5, sm: 4 }, borderRadius: `${RADIUS.xl}px` }}>
        <Typography variant="h6" sx={{ mb: 1 }}>{COPY.guide.entryTitle}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>{COPY.guide.entryIntro}</Typography>
        <Stack spacing={1.5}>
          {ENTRIES.map(e => (
            <Paper key={e.key} variant="outlined"
              sx={{ p: 2, cursor: 'pointer', borderRadius: `${RADIUS.l}px`, '&:hover': { borderColor: 'primary.main' } }}
              onClick={() => pick(e)}>
              <Stack direction="row" spacing={1.5} alignItems="center">
                <Box sx={{ minWidth: 44, display: 'flex', justifyContent: 'center' }}>{e.icon}</Box>
                <Box sx={{ flex: 1 }}>
                  <Typography variant="subtitle2">{e.title}</Typography>
                  <Typography variant="caption" color="text.secondary">{e.desc}</Typography>
                </Box>
                <Button size="small" variant={busy === e.key ? 'contained' : 'outlined'} disabled={!!busy}
                  sx={{ minHeight: 44 }}>
                  {busy === e.key ? '进入…' : '进入'}
                </Button>
              </Stack>
            </Paper>
          ))}
        </Stack>
        {warn && <Typography variant="caption" color="warning.main" sx={{ display: 'block', mt: 2 }}>{warn}</Typography>}
      </Paper>
    </Box>
  );
}
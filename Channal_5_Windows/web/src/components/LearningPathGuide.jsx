import React from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Chip from '@mui/material/Chip';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import { useCourse } from '../course-store.jsx';
import { COPY } from '../content/copy.js';
import { RADIUS } from '../theme.js';

/* 学习引导条（v1.5 任务 3.5）：持续可见当前阶段与阶段目标；允许直接进入后续段（不设硬性拦截） */
export function LearningPathGuide({ sizeClass = 'expanded' }) {
  const { path, setEntrySegment } = useCourse();
  if (!path || !path.segments?.length) return null;
  const compact = sizeClass === 'compact';
  const cur = path.segments.find(s => s.key === path.current) || path.segments[0];
  const idx = path.segments.indexOf(cur);
  const next = path.segments[idx + 1];

  return (
    <Paper variant="outlined" sx={{ p: compact ? 1.5 : 2, borderRadius: `${RADIUS.l}px`, bgcolor: 'background.paper' }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', rowGap: 0.5 }}>
        <Typography variant="subtitle2">{COPY.guide.pathLabel}</Typography>
        {path.segments.map((s, i) => (
          <Chip key={s.key} size="small" variant={s.key === cur.key ? 'filled' : 'outlined'}
            color={s.status === 'done' ? 'success' : s.key === cur.key ? 'primary' : 'default'}
            label={`${i + 1}. ${s.title}`} sx={{ height: 24 }} />
        ))}
      </Stack>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
        {COPY.guide.currentSegment}：{cur.title}　·　{COPY.guide.segmentGoal}：{cur.goal}
      </Typography>
      {cur.status === 'done' && next && (
        <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1, flexWrap: 'wrap', rowGap: 0.5 }}>
          <Typography variant="caption" color="success.main">{COPY.guide.segmentDone}</Typography>
          <Typography variant="caption" color="text.secondary">{COPY.guide.nextSegment}：{next.title}</Typography>
          <Button size="small" variant="outlined" sx={{ minHeight: 44 }} onClick={() => setEntrySegment?.(next.key)}>
            {COPY.guide.enterNext}
          </Button>
        </Stack>
      )}
      {cur.status !== 'done' && next && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
          {COPY.guide.notBlocking}
        </Typography>
      )}
    </Paper>
  );
}
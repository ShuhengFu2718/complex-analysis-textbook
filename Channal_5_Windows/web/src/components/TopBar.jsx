import React from 'react';
import AppBar from '@mui/material/AppBar';
import Toolbar from '@mui/material/Toolbar';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Tooltip from '@mui/material/Tooltip';
import LinearProgress from '@mui/material/LinearProgress';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import MenuIcon from '@mui/icons-material/Menu';
import MenuOpenIcon from '@mui/icons-material/MenuOpen';
import { useCourse } from '../course-store.jsx';
import { COPY } from '../content/copy.js';

/** 课程首页：取学习路径的首章 */
function firstChapterKey() {
  return 'ch00';
}

export function TopBar({ compact = false, onOpenRail, onOpenOutline }) {
  const { chapter, chapterStats, chapterKey, setChapterKey, clearLearningEntry, learner } = useCourse();
  const { total, done } = chapterStats(chapterKey);
  return (
    <AppBar position="static" elevation={0} sx={{ bgcolor: 'topbar.bg', color: 'topbar.fg' }}>
      <Toolbar sx={{ gap: 1, minHeight: { xs: 56, md: 60 } }}>
        {compact && <IconButton color="inherit" edge="start" onClick={onOpenRail} aria-label={COPY.tools.settings}><MenuIcon /></IconButton>}
        <IconButton color="inherit" edge={compact ? false : 'start'} title="返回课程首页" onClick={() => { setChapterKey(firstChapterKey()); clearLearningEntry(); }}>
          <ArrowBackIcon />
        </IconButton>
        <Typography variant="subtitle1" sx={{ display: { xs: 'none', md: 'block' } }} noWrap>
          复分析互动教材
        </Typography>
        <Typography variant="subtitle1" sx={{ flex: 1, textAlign: 'center' }} noWrap>
          {chapter ? chapter.title : '章节详情'}
        </Typography>
        {learner && (
          <Chip size="small" title="你的学习记录按此标识单独保存，无需注册"
            label={`${COPY.edition.learnerPrefix} ${learner.short}`} sx={{ color: 'topbar.fg', bgcolor: 'rgba(255,255,255,.14)', display: { xs: 'none', sm: 'inline-flex' } }} />
        )}
        <Chip
          size="small"
          color={done === total && total > 0 ? 'success' : 'default'}
          label={`${COPY.edition.progressLabel} ${done}/${total}`}
          sx={{ color: done === total ? 'inherit' : 'topbar.fg', bgcolor: done === total ? undefined : 'rgba(255,255,255,.14)' }}
        />
        <Box sx={{ width: 120, display: { xs: 'none', sm: 'block' } }}>
          <LinearProgress variant="determinate" value={total ? (done / total) * 100 : 0} sx={{ borderRadius: 4, height: 6, bgcolor: 'rgba(255,255,255,.2)' }} />
        </Box>
        {compact && <IconButton color="inherit" onClick={onOpenOutline} aria-label={COPY.tools.outlineTab}><MenuOpenIcon /></IconButton>}
      </Toolbar>
    </AppBar>
  );
}
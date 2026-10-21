import React from 'react';
import Box from '@mui/material/Box';
import Tooltip from '@mui/material/Tooltip';
import IconButton from '@mui/material/IconButton';
import Divider from '@mui/material/Divider';
import VerticalAlignTopIcon from '@mui/icons-material/VerticalAlignTop';
import TextIncreaseIcon from '@mui/icons-material/TextIncrease';
import DarkModeIcon from '@mui/icons-material/DarkMode';
import LightModeIcon from '@mui/icons-material/LightMode';
import BookmarkIcon from '@mui/icons-material/Bookmark';
import BookmarkBorderIcon from '@mui/icons-material/BookmarkBorder';
import FlagIcon from '@mui/icons-material/Flag';
import SchoolIcon from '@mui/icons-material/School';
import SettingsIcon from '@mui/icons-material/Settings';
import { Dialog, DialogTitle, DialogContent, Typography } from '@mui/material';
import { useCourse, useView } from '../course-store.jsx';
import { COPY } from '../content/copy.js';
import { DataManagement } from './DataManagement.jsx';

export function ToolRail({ drawer = false }) {
  const { dark, setDark, fontScale, setFontScale, entry, toggleBookmark, bookmarks, plan, edition, learningEntry, setFlash } = useCourse();
  const { setView } = useView();
  const [about, setAbout] = React.useState(false);
  const [settings, setSettings] = React.useState(false);

  const scrollToTop = () => document.getElementById('study-scroll')?.scrollTo({ top: 0, behavior: 'smooth' });
  const jumpNextTodo = () => {
    if (learningEntry === 'logic') {
      setFlash({ msg: '逻辑入门段请直接完成页面中的练习；如需切换阶段，用路径条的「进入下一阶段」', severity: 'info' });
      return;
    }
    /* v1.6：跳到本章下一个未达成的证明任务（练习视图） */
    const next = (plan?.proofTasks || []).find(t => !t.done);
    if (next) {
      setView('practice');
      setTimeout(() => document.getElementById(`task-${next.taskKey}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 120);
    } else {
      setFlash({ msg: '本章的学习任务与证明任务都已达成；可在右侧目录切换到下一章', severity: 'success' });
    }
  };
  const bookmarked = entry && bookmarks.includes(entry.entryKey);

  /* v1.4：发行版事实以 /api/edition 下发为准（前端不自行推断）；未加载完成时回退基础文案 */
  const about_ = edition?.about;
  const dataManagement = edition?.dataManagement === true;

  return (
    <Box sx={{ width: 60, flexShrink: 0, bgcolor: 'background.paper', borderRight: drawer ? 0 : 1, borderColor: 'divider', display: 'flex', flexDirection: 'column', alignItems: 'center', py: 1, gap: 0.5, height: '100%' }}>
      <Tooltip title={COPY.tools.backToTop} placement="right"><IconButton onClick={scrollToTop} sx={{ minWidth: 44, minHeight: 44 }}><VerticalAlignTopIcon fontSize="small" /></IconButton></Tooltip>
      <Tooltip title={COPY.tools.nextTodo} placement="right"><IconButton onClick={jumpNextTodo} sx={{ minWidth: 44, minHeight: 44 }}><FlagIcon fontSize="small" /></IconButton></Tooltip>
      <Tooltip title={`${COPY.tools.fontSize}（${COPY.tools.fontSizeLevels[fontScale]}）`} placement="right"><IconButton onClick={() => setFontScale((fontScale + 1) % 3)} sx={{ minWidth: 44, minHeight: 44 }}><TextIncreaseIcon fontSize="small" /></IconButton></Tooltip>
      <Tooltip title={bookmarked ? COPY.tools.unbookmark : COPY.tools.bookmark} placement="right">
        <IconButton onClick={() => entry && toggleBookmark(entry.entryKey)} color={bookmarked ? 'secondary' : 'default'} sx={{ minWidth: 44, minHeight: 44 }}>
          {bookmarked ? <BookmarkIcon fontSize="small" /> : <BookmarkBorderIcon fontSize="small" />}
        </IconButton>
      </Tooltip>
      <Divider sx={{ width: '60%', my: 1 }} />
      <Tooltip title={COPY.tools.darkMode} placement="right"><IconButton onClick={() => setDark(!dark)} sx={{ minWidth: 44, minHeight: 44 }}>{dark ? <LightModeIcon fontSize="small" /> : <DarkModeIcon fontSize="small" />}</IconButton></Tooltip>
      {dataManagement && (
        <Tooltip title={COPY.tools.dataManagement} placement="right"><IconButton onClick={() => setSettings(true)} sx={{ minWidth: 44, minHeight: 44 }}><SettingsIcon fontSize="small" /></IconButton></Tooltip>
      )}
      <Box sx={{ flex: 1 }} />
      <Tooltip title={COPY.tools.about} placement="right"><IconButton onClick={() => setAbout(true)} sx={{ minWidth: 44, minHeight: 44 }}><SchoolIcon fontSize="small" /></IconButton></Tooltip>

      <Dialog open={about} onClose={() => setAbout(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{COPY.edition.title}</DialogTitle>
        <DialogContent>
          <Typography variant="body2" paragraph>
            {about_
              ? <>复分析互动教材 · {about_.version}（{about_.editionLabel}）。</>
              : <>复分析互动教材。</>}
          </Typography>
          {about_?.purgeNote && (
            <Typography variant="body2">
              {about_.purgeNote}
            </Typography>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={settings} onClose={() => setSettings(false)} maxWidth="xs" fullWidth>
        <DialogTitle>{COPY.tools.settings}</DialogTitle>
        <DialogContent dividers sx={{ px: 0 }}>
          <DataManagement />
        </DialogContent>
      </Dialog>
    </Box>
  );
}
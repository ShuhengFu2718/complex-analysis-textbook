import React, { useMemo, useState } from 'react';
import Paper from '@mui/material/Paper';
import Tabs from '@mui/material/Tabs';
import Tab from '@mui/material/Tab';
import TextField from '@mui/material/TextField';
import InputAdornment from '@mui/material/InputAdornment';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import ListItemIcon from '@mui/material/ListItemIcon';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Typography from '@mui/material/Typography';
import IconButton from '@mui/material/IconButton';
import SearchIcon from '@mui/icons-material/Search';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import RadioIcon from '@mui/icons-material/RadioButtonUnchecked';
import BookmarkIcon from '@mui/icons-material/Bookmark';
import SendIcon from '@mui/icons-material/Send';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import InputBase from '@mui/material/InputBase';
import { useCourse } from '../course-store.jsx';
import { api } from '../api.js';
import { COPY } from '../content/copy.js';

const W = { expanded: 400, medium: 320 };   // v1.3 移动端分档：expanded 现状零漂移、medium 收窄

export function OutlinePanel({ sizeClass = 'expanded', fullWidth = false }) {
  const [tab, setTab] = useState(0);
  const width = fullWidth ? '100%' : (W[sizeClass] || W.expanded);
  return (
    <Paper square elevation={0} sx={{ width, flexShrink: 0, borderLeft: fullWidth ? 0 : 1, borderColor: 'divider', display: 'flex', flexDirection: 'column', bgcolor: 'background.paper', height: '100%' }}>
      <Tabs value={tab} onChange={(_e, v) => setTab(v)} variant="fullWidth" sx={{ borderBottom: 1, borderColor: 'divider', minHeight: 48 }}>
        <Tab label={COPY.tools.outlineTab} /><Tab label={COPY.tools.discussionTab} /><Tab label={COPY.tools.notesTab} /><Tab label={COPY.tools.annotationTab} />
      </Tabs>
      {tab === 0 && <OutlineTree />}
      {tab === 1 && <DiscussionPanel />}
      {tab === 2 && <NotesPanel />}
      {tab === 3 && <AnnotationPanel />}
    </Paper>
  );
}

/* ---------------- 目录树（段 → 章 → 教材学习 / 证明任务） ---------------- */

function OutlineTree() {
  const { outline, chapterKey, openChapter } = useCourse();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState({});

  const segments = useMemo(() => {
    const segs = outline?.segments || [];
    if (!q.trim()) return segs;
    const k = q.trim().toLowerCase();
    return segs.map(s => ({
      ...s,
      chapters: s.chapters.filter(c => c.title.toLowerCase().includes(k))
    })).filter(s => s.chapters.length > 0);
  }, [outline, q]);

  const toggle = key => setOpen(o => ({ ...o, [key]: !o[key] }));

  /* 进入某章的某个视图；跨章时显式指定落点（同一章内由界面上的切换器负责） */
  const go = (c, view) => {
    if (c.chapterKey === chapterKey) return;
    openChapter(c.chapterKey, null, null, view);
  };

  return (
    <>
      <Box sx={{ p: 1.5, pb: 0 }}>
        <TextField
          fullWidth size="small" placeholder={COPY.tools.outlineSearch} value={q} onChange={e => setQ(e.target.value)}
          InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment>, sx: { borderRadius: 20, bgcolor: 'action.hover' } }}
        />
      </Box>
      <List dense sx={{ flex: 1, overflowY: 'auto', pt: 1 }} disablePadding>
        {segments.map(seg => {
          const sk = `s-${seg.key}`;
          return (
            <React.Fragment key={seg.key}>
              <ListItemButton onClick={() => toggle(sk)} sx={{ py: 0.75, minHeight: 44, bgcolor: 'action.hover' }}>
                <ListItemIcon sx={{ minWidth: 28 }}>{open[sk] === false ? <ExpandMoreIcon fontSize="small" /> : <ExpandLessIcon fontSize="small" />}</ListItemIcon>
                <ListItemText primary={<Typography variant="subtitle2">{seg.title}</Typography>} />
              </ListItemButton>
              {open[sk] !== false && seg.chapters.map(c => {
                const ck = `c-${c.chapterKey}`;
                const active = c.chapterKey === chapterKey;
                const unitDone = (c.unitCount ?? 0) > 0 && (c.unitDoneCount ?? 0) >= (c.unitCount ?? 0);
                const proofDone = (c.proofCount ?? 0) > 0 && (c.proofDoneCount ?? 0) >= (c.proofCount ?? 0);
                const allDone = unitDone && proofDone;
                return (
                  <React.Fragment key={c.chapterKey}>
                    <ListItemButton onClick={() => toggle(ck)} sx={{ pl: 3, py: 0.5, minHeight: 44 }}>
                      <ListItemIcon sx={{ minWidth: 26 }}>{open[ck] === false ? <ExpandMoreIcon fontSize="small" /> : <ExpandLessIcon fontSize="small" />}</ListItemIcon>
                      <ListItemText primary={<Typography variant="body2">第{c.chapter}章　{c.title}</Typography>} />
                      <Chip size="small" label={allDone ? COPY.tools.complete : COPY.tools.todo}
                        color={allDone ? 'success' : 'secondary'} variant="outlined" sx={{ height: 20, fontSize: 11 }} />
                    </ListItemButton>
                    {open[ck] !== false && (
                      <List dense disablePadding>
                        <ListItemButton sx={{ pl: 5, py: 0.25, minHeight: 44, bgcolor: active ? 'primary.light' : undefined }}
                          onClick={() => go(c, 'study')}>
                          <ListItemIcon sx={{ minWidth: 26 }}>
                            {unitDone ? <CheckCircleIcon sx={{ fontSize: 16, color: 'success.main' }} /> : <RadioIcon sx={{ fontSize: 12, color: 'divider' }} />}
                          </ListItemIcon>
                          <ListItemText primary={<Typography variant="body2">{COPY.chapter.studyTab}</Typography>} />
                          <Chip size="small" variant="outlined" label={`${c.unitDoneCount ?? 0}/${c.unitCount ?? 0}`}
                            sx={{ height: 18, minWidth: 18, fontSize: 11 }} />
                        </ListItemButton>
                        <ListItemButton sx={{ pl: 5, py: 0.25, minHeight: 44, bgcolor: active ? 'primary.light' : undefined }}
                          onClick={() => go(c, 'practice')}>
                          <ListItemIcon sx={{ minWidth: 26 }}>
                            {proofDone ? <CheckCircleIcon sx={{ fontSize: 16, color: 'success.main' }} /> : <RadioIcon sx={{ fontSize: 12, color: 'divider' }} />}
                          </ListItemIcon>
                          <ListItemText primary={<Typography variant="body2">{COPY.chapter.practiceTab}</Typography>} />
                          <Chip size="small" variant="outlined" label={`${c.proofDoneCount ?? 0}/${c.proofCount ?? 0}`}
                            sx={{ height: 18, minWidth: 18, fontSize: 11 }} />
                        </ListItemButton>
                      </List>
                    )}
                  </React.Fragment>
                );
              })}
            </React.Fragment>
          );
        })}
      </List>
    </>
  );
}

/* ---------------- 讨论区 ---------------- */

function DiscussionPanel() {
  const { chapterKey, chapter } = useCourse();
  const [posts, setPosts] = useState([]);
  const [text, setText] = useState('');
  const load = () => api.discussions(chapterKey).then(setPosts).catch(() => {});
  React.useEffect(() => { load(); }, [chapterKey]);  // eslint-disable-line
  const send = () => { if (!text.trim()) return; api.addDiscussion(chapterKey, text).then(() => { setText(''); load(); }); };
  return (
    <>
      <Box sx={{ p: 1.5, display: 'flex', gap: 1 }}>
        <InputBase fullWidth multiline minRows={2} placeholder={`在「${chapter?.title ?? ''}」提问…`} value={text} onChange={e => setText(e.target.value)}
          sx={{ border: 1, borderColor: 'divider', borderRadius: 2, px: 1.5, py: 1, bgcolor: 'action.hover' }} />
        <IconButton color="primary" onClick={send} sx={{ alignSelf: 'flex-end' }}><SendIcon /></IconButton>
      </Box>
      <List sx={{ flex: 1, overflowY: 'auto' }} dense>
        {posts.map(p => (
          <ListItemButton key={p.id} alignItems="flex-start" disableGutters sx={{ px: 2 }}>
            <ListItemText
              primary={<Typography variant="caption" color="text.secondary">{p.author} · {new Date(p.at).toLocaleString('zh-CN')}</Typography>}
              secondary={<Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', color: 'text.primary' }}>{p.text}</Typography>} />
          </ListItemButton>
        ))}
      </List>
    </>
  );
}

/* ---------------- 笔记 ---------------- */

function NotesPanel() {
  const { stepId, chapter } = useCourse();
  const [notes, setNotes] = useState([]);
  const [text, setText] = useState('');
  const load = () => api.viewNotes().then(setNotes).catch(() => {});
  React.useEffect(() => { load(); }, []);  // eslint-disable-line
  const add = () => { if (!text.trim()) return; api.viewAddNote(stepId, text).then(() => { setText(''); load(); }); };
  return (
    <>
      <Box sx={{ p: 1.5, display: 'flex', gap: 1 }}>
        <InputBase fullWidth multiline minRows={2} placeholder={COPY.tools.notePlaceholder} value={text} onChange={e => setText(e.target.value)}
          sx={{ border: 1, borderColor: 'divider', borderRadius: 2, px: 1.5, py: 1, bgcolor: 'action.hover', fontSize: 16 }} />
        <IconButton color="primary" onClick={add} sx={{ alignSelf: 'flex-end' }}><SendIcon /></IconButton>
      </Box>
      <List sx={{ flex: 1, overflowY: 'auto' }} dense>
        {notes.map(n => (
          <ListItem key={n.id} alignItems="flex-start" disableGutters sx={{ px: 2 }}
            secondaryAction={<IconButton edge="end" size="small" onClick={() => api.viewDelNote(n.id).then(load)}><DeleteIcon fontSize="small" /></IconButton>}>
            <ListItemText
              primary={<Typography variant="caption" color="text.secondary">{chapter?.title || COPY.tools.taskLabel} · {new Date(n.at).toLocaleString('zh-CN')}</Typography>}
              secondary={<Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', color: 'text.primary' }}>{n.text}</Typography>} />
          </ListItem>
        ))}
        {!notes.length && <Typography variant="caption" color="text.secondary" sx={{ px: 2 }}>{COPY.tools.noNotes}</Typography>}
      </List>
    </>
  );
}

/* ---------------- 我的收藏（不呈现内部锚点与实现载体） ---------------- */

function AnnotationPanel() {
  const { bookmarks, outline, openChapter } = useCourse();
  const marked = (outline?.segments ?? []).flatMap(s => s.chapters)
    .flatMap(c => c.entries.filter(e => bookmarks.includes(e.entryKey)).map(e => ({ c, e })));
  return (
    <Box sx={{ flex: 1, overflowY: 'auto', p: 2 }}>
      <Typography variant="subtitle2" gutterBottom>{COPY.tools.myBookmarks}（{marked.length}）</Typography>
      <List dense disablePadding>
        {marked.map(({ c, e }) => (
          <ListItemButton key={e.entryKey} sx={{ borderRadius: 2, minHeight: 44 }}
            onClick={() => openChapter(c.chapterKey, e.entryKey)}>
            <ListItemIcon sx={{ minWidth: 30 }}><BookmarkIcon fontSize="small" color="secondary" /></ListItemIcon>
            <ListItemText primary={<Typography variant="body2">{e.name}</Typography>}
              secondary={<Typography variant="caption">{c.title}</Typography>} />
          </ListItemButton>
        ))}
        {!marked.length && <Typography variant="caption" color="text.secondary">{COPY.tools.annotationEmpty}</Typography>}
      </List>
    </Box>
  );
}

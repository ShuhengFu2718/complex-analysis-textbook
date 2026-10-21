import React, { useState } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogActions from '@mui/material/DialogActions';
import Alert from '@mui/material/Alert';
import Divider from '@mui/material/Divider';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import { api } from '../api.js';
import { useCourse } from '../course-store.jsx';

/* 十类清除封闭枚举（前端界面偏好由前端同步执行，不经数据清除接口） */
const CATEGORIES = [
  { key: 'progress', label: '学习进度' },
  { key: 'notes', label: '笔记' },
  { key: 'bookmarks', label: '收藏' },
  { key: 'answers', label: '填空作答' },
  { key: 'learnMode', label: '学习方式偏好' },
  { key: 'learningEntry', label: '学习起点' },
  { key: 'logicAnswers', label: '逻辑练习作答' },
  { key: 'discussions', label: '讨论帖（全班共享，清除影响所有人）' },
  { key: 'judgeTemp', label: '判卷临时文件残留' }
];
const PREF_KEY = 'c5-prefs';
const FRONT_PREF_LABEL = '界面偏好（深色模式 / 字号）';

/* 数据管理（v1.4，仅本地版渲染）：按类勾选 / 全部清除 + 强制确认 + 状态即时刷新 */
export function DataManagement() {
  const { reloadAfterPurge, setDark, setFontScale } = useCourse();
  const [checked, setChecked] = useState({});
  const [confirming, setConfirming] = useState(false);
  const [results, setResults] = useState(null);
  const [busy, setBusy] = useState(false);

  const selected = CATEGORIES.filter(c => checked[c.key]).map(c => c.key);
  const allSelected = selected.length === CATEGORIES.length;

  const doPurge = async () => {
    setBusy(true); setResults(null);
    const cats = allSelected ? [...selected, 'frontendPrefs'] : [...selected];
    const hasPrefs = cats.includes('frontendPrefs');
    const serverCats = cats.filter(c => c !== 'frontendPrefs');
    const out = [];
    if (hasPrefs) {
      try { localStorage.removeItem(PREF_KEY); setDark(false); setFontScale(0); out.push({ category: 'frontendPrefs', ok: true }); }
      catch (e) { out.push({ category: 'frontendPrefs', ok: false, error: String(e.message || e) }); }
    }
    if (serverCats.length) {
      try {
        const r = await api.purge(serverCats);
        out.push(...(r.results || []));
      } catch (e) { out.push({ category: serverCats.join(','), ok: false, error: e.message }); }
    }
    setResults(out);
    setConfirming(false);
    setBusy(false);
    if (out.some(x => x.ok)) reloadAfterPurge();
  };

  return (
    <Box sx={{ p: 2 }}>
      <Typography variant="subtitle2" gutterBottom>数据管理</Typography>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1.5 }}>
        你的学习记录保存在本机。清除后不可恢复；学习者身份标识保留。课程内容与题库不受影响。
      </Typography>
      <Stack spacing={0.25}>
        {CATEGORIES.map(c => (
          <FormControlLabel key={c.key} sx={{ ml: -1 }}
            control={<Checkbox size="small" checked={!!checked[c.key]} onChange={e => setChecked(v => ({ ...v, [c.key]: e.target.checked }))} />}
            label={<Typography variant="body2">{c.label}</Typography>} />
        ))}
        <FormControlLabel sx={{ ml: -1 }}
          control={<Checkbox size="small" checked={!!checked.frontendPrefs} onChange={e => setChecked(v => ({ ...v, frontendPrefs: e.target.checked }))} />}
          label={<Typography variant="body2">{FRONT_PREF_LABEL}</Typography>} />
      </Stack>
      <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
        <Button size="small" variant="outlined" color="inherit" disabled={busy}
          onClick={() => { const all = {}; CATEGORIES.forEach(c => { all[c.key] = true; }); all.frontendPrefs = true; setChecked(all); setConfirming(true); }}
          startIcon={<DeleteOutlineIcon />}>
          全部清除
        </Button>
        <Button size="small" variant="contained" color="error" disabled={busy || selected.length === 0 && !checked.frontendPrefs}
          onClick={() => setConfirming(true)}>
          清除所选（{selected.length + (checked.frontendPrefs ? 1 : 0)}）
        </Button>
      </Stack>

      {results && (
        <Alert severity={results.every(r => r.ok) ? 'success' : 'warning'} sx={{ mt: 2 }}>
          {results.map(r => (
            <Typography key={r.category} variant="caption" sx={{ display: 'block' }}>
              {r.category}：{r.ok ? '已清除' : `失败（${r.error || '未知错误'}，数据完整可重试）`}
            </Typography>
          ))}
        </Alert>
      )}

      <Dialog open={confirming} onClose={() => !busy && setConfirming(false)} maxWidth="xs" fullWidth>
        <DialogTitle>确认清除？</DialogTitle>
        <DialogContent>
          <DialogContentText component="div">
            <Typography variant="body2" sx={{ mb: 1 }}>将清除以下类别：</Typography>
            {Object.entries(checked).filter(([, v]) => v).map(([k]) => (
              <Typography key={k} variant="caption" sx={{ display: 'block' }}>· {CATEGORIES.find(c => c.key === k)?.label || (k === 'frontendPrefs' ? '前端界面偏好' : k)}</Typography>
            ))}
            <Divider sx={{ my: 1 }} />
            <Typography variant="body2" color="error.main" fontWeight={600}>清除后不可恢复。</Typography>
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirming(false)} disabled={busy}>取消</Button>
          <Button onClick={doPurge} color="error" variant="contained" disabled={busy} autoFocus>{busy ? '清除中…' : '确认清除'}</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
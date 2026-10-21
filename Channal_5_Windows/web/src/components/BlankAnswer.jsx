import React, { useState } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';

import { api } from '../api.js';
import { useCourse } from '../course-store.jsx';

/* L1/L2 非代码填空：持久化作答（提交后完成状态不变） */
export function BlankAnswer({ taskKey, layer, blanks, fs }) {
  const { answers, setAnswer } = useCourse();
  const slots = (blanks || []).filter(b => b.layer === layer);
  const [draft, setDraft] = useState({});
  const [saved, setSaved] = useState({});
  const [err, setErr] = useState({});

  if (!slots.length) return null;

  const submit = slot => {
    const text = (draft[slot.slotKey] ?? '').trim();
    if (!text) { setErr(e => ({ ...e, [slot.slotKey]: '内容为空，不能提交' })); return; }
    if (text.length > 2000) { setErr(e => ({ ...e, [slot.slotKey]: '超出 2000 字符上限' })); return; }
    setErr(e => ({ ...e, [slot.slotKey]: null }));
    api.viewSaveAnswer(taskKey, layer, slot.slotKey, text)
      .then(r => { setAnswer(r.key || `${taskKey}::${layer}::${slot.slotKey}`, { text: r.text, submittedAt: r.submittedAt }); setSaved(s => ({ ...s, [slot.slotKey]: true })); })
      .catch(e => setErr(e2 => ({ ...e2, [slot.slotKey]: `保存失败：${e.message}（输入已保留，可重试）` })));
  };

  return (
    <Stack spacing={1.5} sx={{ mt: 1.5 }}>
      {slots.map(slot => {
        const key = `${taskKey}::${layer}::${slot.slotKey}`;
        const savedEntry = answers[key];
        const value = draft[slot.slotKey] ?? savedEntry?.text ?? '';
        return (
          <Box key={slot.slotKey} sx={{ p: 1.5, border: 1, borderColor: 'divider', borderRadius: 2 }}>
            <Typography variant="body2" sx={{ fontSize: Math.round(14 * fs * 0.9), color: 'text.secondary' }}>{slot.prompt}</Typography>
            <TextField
              fullWidth multiline minRows={2} maxRows={6} value={value} size="small"
              onChange={e => { setDraft(d => ({ ...d, [slot.slotKey]: e.target.value })); setSaved(s => ({ ...s, [slot.slotKey]: false })); }}
              inputProps={{ maxLength: 2100, style: { fontSize: Math.max(16, 13 * fs) } }}
              placeholder="在此作答（提交后可随时回顾）"
              sx={{ mt: 1 }}
            />
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1, flexWrap: 'wrap', rowGap: 0.5 }}>
              <Button size="small" variant="contained" color="primary" sx={{ minHeight: 44 }} onClick={() => submit(slot)}>提交保存</Button>
              {saved[slot.slotKey] && <Typography variant="caption" color="success.main">已保存</Typography>}
              {savedEntry && !saved[slot.slotKey] && (
                <Typography variant="caption" color="text.secondary">
                  最近提交：{new Date(savedEntry.submittedAt).toLocaleString('zh-CN')}
                </Typography>
              )}
            </Stack>
            {err[slot.slotKey] && <Typography variant="caption" color="error.main" sx={{ display: 'block', mt: 0.5 }}>{err[slot.slotKey]}</Typography>}
          </Box>
        );
      })}
    </Stack>
  );
}
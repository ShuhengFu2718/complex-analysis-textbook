import React, { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import FormControlLabel from '@mui/material/FormControlLabel';
import Checkbox from '@mui/material/Checkbox';
import Alert from '@mui/material/Alert';
import Chip from '@mui/material/Chip';
import Paper from '@mui/material/Paper';
import { api } from '../api.js';
import { COPY } from '../content/copy.js';
import { ALLOW, ALIAS, project, projectList } from '../content/purify.js';
import { stableKeys } from '../utils/stable-key.js';
import { RADIUS } from '../theme.js';

/* 逻辑练习组件（任务 7.6）：六题型作答 + 即时判定 + 错误定位；自评题不计入正确率 */

/* 触控 44px（design FE-4，验收 A4）：逻辑作答的输入框（fill/order/match/默认/真值表）
 * 单行输入默认 40px 高，统一抬到 ≥44 命中框；字号 16 由 inputProps 保持。 */
const INPUT_44 = { '& .MuiInputBase-input': { minHeight: 44 } };

function AnswerArea({ ex, value, onChange }) {
  switch (ex.type) {
    case 'choice': {
      const options = ex.options || [];
      /* 键取选项文案（与排序无关），不用数组下标 */
      const optKeys = stableKeys(options, o => String(o));
      return (
        <Stack>
          {options.map((o, i) => (
            <FormControlLabel key={optKeys[i]} sx={{ ml: 0, minHeight: 44 }}
              control={<Checkbox size="small" sx={{ width: 44, height: 44 }} checked={(value || []).includes(i)}
                onChange={e => { const set = new Set(value || []); if (e.target.checked) set.add(i); else set.delete(i); onChange([...set]); }} />}
              label={<Typography variant="body2">{String.fromCharCode(65 + i)}. {o}</Typography>} />
          ))}
        </Stack>
      );
    }
    case 'judge':
      return (
        <Stack direction="row" spacing={1}>
          {[['对', true], ['错', false]].map(([label, v]) => (
            <Button key={label} size="small" variant={value === v ? 'contained' : 'outlined'} sx={{ minHeight: 44 }} onClick={() => onChange(v)}>{label}</Button>
          ))}
        </Stack>
      );
    case 'fill':
      return <TextField fullWidth size="small" sx={INPUT_44} value={value || ''} onChange={e => onChange(e.target.value)}
        placeholder="在此填写" inputProps={{ style: { fontSize: 16 } }} />;
    case 'order':
      return <TextField fullWidth size="small" sx={INPUT_44} value={value || ''} onChange={e => onChange(e.target.value)}
        placeholder="按正确顺序依次填写（以逗号分隔）" inputProps={{ style: { fontSize: 16 } }} />;
    case 'match':
      return <TextField fullWidth size="small" sx={INPUT_44} value={value || ''} onChange={e => onChange(e.target.value)}
        placeholder="填写配对关系（以逗号分隔）" inputProps={{ style: { fontSize: 16 } }} />;
    case 'truth-table': {
      /* 前两列恒为变量赋值（模板下发时只读），其余列为学习者待填真值列 */
      const isVarCol = c => c <= 1;
      const rows = value || [];
      /* 列键取列头文字、行键取只读变量赋值组合（与顺序无关），不用数组下标 */
      const colKeys = stableKeys(ex.rows || [], h => String(h));
      const rowKeys = stableKeys(rows, row => (row || []).slice(0, 2).map(c => String(c)).join('-'));
      return (
        <Box sx={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse' }}>
            <thead>
              <tr>{(ex.rows || []).map((h, i) => <th key={colKeys[i]} style={{ border: '1px solid', padding: 6 }}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((row, r) => (
                <tr key={rowKeys[r]}>
                  {row.map((cell, c) => (
                    <td key={colKeys[c] ?? `col-${c}`} style={{ border: '1px solid', padding: 4 }}>
                      {isVarCol(c)
                        ? <Typography variant="body2">{String(cell)}</Typography>
                        : <TextField size="small" sx={INPUT_44} value={cell ?? ''} onChange={e => {
                          const next = (value || []).map(x => x.slice());
                          if (!next[r]) return;
                          next[r][c] = e.target.value === '真' ? true : e.target.value === '假' ? false : e.target.value;
                          onChange(next);
                        }} inputProps={{ style: { fontSize: 16, width: 48 } }} />}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </Box>);
    }
    default:
      return <TextField fullWidth size="small" sx={INPUT_44} value={value || ''} onChange={e => onChange(e.target.value)} inputProps={{ style: { fontSize: 16 } }} />;
  }
}

export function LogicExercise({ unitId, onJudged }) {
  const [data, setData] = useState(null);
  const [answers, setAnswers] = useState({});
  const [results, setResults] = useState({});
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    setData(null); setResults({});
    api.logicExercises(unitId).then(d => {
      /* 第二道前端防线：练习数据按视图字段白名单投影后再进入渲染 */
      const exercises = projectList(d?.exercises, ALLOW.exercise, ALIAS.exercise);
      setData({ exercises });
      /* 真值表题：按列头生成 2^n 行变量赋值模板（与题库答案行序一致），结果列留空待填 */
      const init = {};
      for (const ex of exercises) {
        if (ex.type !== 'truth-table' || !ex.rows?.length) continue;
        const vars = Math.min(2, ex.rows.length - 1);
        init[ex.id] = Array.from({ length: 2 ** vars }, (_, r) => {
          const row = [];
          for (let c = 0; c < ex.rows.length; c++) {
            row.push(c < vars ? ((r >> (vars - 1 - c)) & 1) === 0 : '');
          }
          return row;
        });
      }
      setAnswers(init);
    }).catch(() => { setData({ exercises: [] }); setAnswers({}); });
  }, [unitId]);

  const submit = ex => {
    setBusy(ex.id);
    api.logicJudge(unitId, ex.id, answers[ex.id])
      .then(r => {
        /* 判定结果同样按白名单投影（内部标识不进入渲染数据） */
        const judged = project(r, ALLOW.judgeResult, ALIAS.judgeResult);
        setResults(prev => ({ ...prev, [ex.id]: judged }));
        /* 判定入库后立即同步正确率，避免滞留页面显示旧进度 */
        if (judged?.scored && typeof onJudged === 'function') onJudged();
      })
      .catch(() => setResults(prev => ({ ...prev, [ex.id]: { error: COPY.exercise.notReady } })))
      .finally(() => setBusy(null));
  };

  if (!data) return <Typography sx={{ color: 'text.secondary' }}>{COPY.common.loading}</Typography>;
  if (!data.exercises?.length) return <Typography variant="caption" color="text.secondary">{COPY.exercise.empty}</Typography>;

  return (
    <Stack spacing={2}>
      {data.exercises.map(ex => {
        const r = results[ex.id];
        return (
          <Paper key={ex.id} variant="outlined" sx={{ p: 2, borderRadius: `${RADIUS.l}px` }}>
            <Typography variant="body2" sx={{ mb: 1 }}>{ex.stem}</Typography>
            {!ex.scored && <Chip size="small" variant="outlined" label={COPY.exercise.selfCheck} sx={{ mb: 1 }} />}
            <AnswerArea ex={ex} value={answers[ex.id]} onChange={v => setAnswers(a => ({ ...a, [ex.id]: v }))} />
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1 }}>
              <Button size="small" variant="contained" disabled={busy === ex.id} onClick={() => submit(ex)} sx={{ minHeight: 44 }}>
                {busy === ex.id ? COPY.exercise.submitting : COPY.exercise.submit}
              </Button>
              {r && !r.error && r.scored && (
                <Chip size="small" color={r.correct ? 'success' : 'warning'} label={r.correct ? COPY.exercise.correct : COPY.exercise.wrong} />
              )}
            </Stack>
            {r && !r.error && r.scored && !r.correct && (
              <Alert severity="info" variant="outlined" sx={{ mt: 1 }}>
                <Typography variant="caption" sx={{ display: 'block' }}>{COPY.exercise.answerIs}：{JSON.stringify(r.answer)}</Typography>
                {r.knowledgePoint && <Typography variant="caption" sx={{ display: 'block' }}>{COPY.exercise.knowledgePoint}：{r.knowledgePoint}</Typography>}
                {r.commonError && <Typography variant="caption" sx={{ display: 'block' }}>{COPY.exercise.commonError}：{r.commonError}</Typography>}
              </Alert>
            )}
            {r && r.error && <Typography variant="caption" color="warning.main" sx={{ display: 'block', mt: 1 }}>{r.error}</Typography>}
          </Paper>
        );
      })}
    </Stack>
  );
}
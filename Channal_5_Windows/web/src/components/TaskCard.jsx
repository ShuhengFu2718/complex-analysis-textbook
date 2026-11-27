import React, { useState, useEffect, useMemo } from 'react';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Chip from '@mui/material/Chip';
import Avatar from '@mui/material/Avatar';
import Tabs from '@mui/material/Tabs';
import Tab from '@mui/material/Tab';
import Button from '@mui/material/Button';
import Collapse from '@mui/material/Collapse';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import LockIcon from '@mui/icons-material/Lock';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import LightbulbIcon from '@mui/icons-material/Lightbulb';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import LockOpenIcon from '@mui/icons-material/LockOpen';
import VisibilityIcon from '@mui/icons-material/Visibility';
import { useCourse } from '../course-store.jsx';
import { api } from '../api.js';
import { useLiveReview } from '../hooks/useLiveReview.js';
import { LAYER_TONE, LOCKED_TONE, RADIUS } from '../theme.js';
import { COPY } from '../content/copy.js';
import { stableKeys } from '../utils/stable-key.js';
import { BlankAnswer } from './BlankAnswer.jsx';

const LAYERS = ['L1', 'L2', 'L3', 'L4'];

const LAYER_NAME = { L1: '理解自检', L2: '表述练习', L3: '填空证明', L4: '完整证明' };

/* 就绪度门禁：不可用的学习方式以教学语言说明 */
function layerDisabled(step, layer) {
  const avail = step.availableLayers || ['L1', 'L2', 'L3', 'L4'];
  return avail.includes(layer) ? null : COPY.tools.layerUnavailable;
}

const HOLE_RE = /⟦HOLE:([^⟧]+)⟧/g;
const assemble = (skeleton, fills) => String(skeleton || '').replace(HOLE_RE, (_m, k) => fills?.[k] ?? '');

/* 任务卡记忆化：切视图时父组件重渲染，但任务卡自身状态（已填答案、已写代码）需原样保留，
   故在 props 未变且课程上下文未变时跳过重渲染。 */
export const TaskCard = React.memo(function TaskCard({ step, index, fs, focusLayer, locked: lockedProp }) {
  const { progress, completeStep, isLocked, learnMode, chapter } = useCourse();
  const done = !!progress[step.taskKey]?.done;
  const locked = lockedProp !== undefined ? lockedProp : isLocked(step);
  /* 学习方式：任务卡初始层取学习方式偏好对应层（L4 本批未实现，回退 L1；手动切换不写回全局） */
  const [tab, setTab] = useState(() => {
    const l = LAYERS.includes(learnMode) ? learnMode : 'L1';
    return l === 'L4' ? 'L1' : l;
  });
  const [showHints, setShowHints] = useState(false);
  const [code, setCode] = useState('');
  const [quiz, setQuiz] = useState(null);
  const [fills, setFills] = useState({});
  const [judging, setJudging] = useState(false);
  const [result, setResult] = useState(null);
  const [reference, setReference] = useState(null);
  const [l2, setL2] = useState({ text: '', checking: false, res: null, err: null });

  const layers = step.layers || {};
  const ec = useEc(step.taskKey);
  const chapterL2Enabled = (step.availableLayers || ['L1', 'L2', 'L3', 'L4']).includes('L2');
  /* 列表键取条目内容（与排序无关），不用数组下标 */
  const hintKeys = stableKeys(step.hints, h => String(h));
  const distractorKeys = stableKeys(step.distractors, d => String(d));

  /* 教学方式（StudyPane mode）驱动卡片切层：仅在切换到可用层时同步（P1-3 单源联动） */
  useEffect(() => {
    if (!focusLayer || !LAYERS.includes(focusLayer)) return;
    const dis = focusLayer === 'L3' ? layerDisabled(step, 'L3')
      : focusLayer === 'L4' ? COPY.tools.layerUnavailable
      : null;
    if (!dis) setTab(focusLayer);
  }, [focusLayer, step]);

  useEffect(() => {
    api.viewQuiz(step.taskKey).then(setQuiz).catch(() => setQuiz({ mode: 'free', blanks: [] }));
  }, []);  // eslint-disable-line

  const reviewCode = useMemo(() => {
    if (tab !== 'L3') return '';
    if (quiz?.mode === 'level') {
      /* QA-05-frontend-002 收口（design FE-3）：挂载时的空骨架不是「用户输入」——
         level 卡打开 L3 时所有挖空为空 ⇒ reviewCode 喂空串（≠骨架），与 hook 的骨架基线
         共同保证「零输入零审查」；首次真实输入后 reviewCode 非空且 ≠ 基线 ⇒ 正常触发。 */
      return Object.values(fills).some(v => v && v.trim()) ? assemble(quiz.skeleton, fills) : '';
    }
    return code;
  }, [tab, quiz, fills, code]);
  const { review, state: reviewState } = useLiveReview(step.taskKey, reviewCode, tab === 'L3');

  const isLevel = quiz?.mode === 'level';
  const judge = () => {
    setJudging(true); setResult(null);
    const p = isLevel ? api.viewJudgeLevel(step.taskKey, Object.fromEntries(quiz.holes.map(h => [h.key, (fills[h.key] ?? '').trim()])))
      : api.viewJudge(step.taskKey, code);
    p.then(setResult).catch(e => setResult({ ok: false, output: e.message, status: e.status })).finally(() => setJudging(false));
  };

  const l2check = () => {
    setL2(s => ({ ...s, checking: true, err: null }));
    api.viewL2check(step.taskKey, l2.text)
      .then(res => setL2(s => ({ ...s, res, checking: false })))
      .catch(e => setL2(s => ({ ...s, err: e.message, checking: false })));
  };

  const tone = LAYER_TONE[tab] || LAYER_TONE.L1;
  const disabledL3 = layerDisabled(step, 'L3');
  const disabledL4 = layerDisabled(step, 'L4') || COPY.tools.layerUnavailable;  // L4 完整证明本批未实现，恒为锁定并给出说明（P1-1）

  const judgeDone = result?.level?.passed === true;
  const revealAvailable = (result || reviewState === 'done') && quiz?.hasReference;

  return (
    <Card id={`task-${step.taskKey}`} sx={{ borderRadius: `${RADIUS.l}px`, borderColor: done ? 'success.main' : 'divider', borderWidth: done ? 1.5 : 1 }}>
      <CardContent sx={{ pb: '12px !important' }}>
        <Stack direction="row" alignItems="center" spacing={1.5}>
          <Avatar sx={{ width: 32, height: 32, fontSize: 14, bgcolor: done ? 'success.main' : 'primary.main' }}>{index}</Avatar>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="body1" sx={{ fontSize: Math.round(16 * fs) }}>{step.intent || COPY.tools.taskLabel}</Typography>
          </Box>
          {done
            ? <Tooltip title={`${COPY.tools.doneAt} ${new Date(progress[step.taskKey].at).toLocaleString('zh-CN')}`}><CheckCircleIcon color="success" /></Tooltip>
            : locked
              ? <Tooltip title={COPY.tools.locked}><LockIcon sx={{ color: LOCKED_TONE.fg, opacity: LOCKED_TONE.alpha }} /></Tooltip>
              : <LockOpenIcon sx={{ color: 'text.secondary', opacity: LOCKED_TONE.alpha }} />}
        </Stack>

        {/* 四层学习方式投影（页签横向滚动适配窄屏；按层取教学语义色） */}
        <Tabs value={tab} onChange={(_e, v) => setTab(v)} variant="scrollable" scrollButtons="auto" sx={{ mt: 1.5, minHeight: 34, '& .MuiTab-root': { minHeight: 34, py: 0.5 } }}>
          {LAYERS.map(l => {
            const dis = l === 'L3' ? disabledL3 : l === 'L4' ? disabledL4 : null;
            return <Tab key={l} value={l} disabled={!!dis} label={
              <Tooltip title={dis || `${l} ${LAYER_NAME[l]}`}><span style={{ fontSize: 13 }}>{l} {LAYER_NAME[l]}</span></Tooltip>
            } />;
          })}
        </Tabs>
        <Box sx={{ p: 1.5, bgcolor: tone.bg, color: tone.fg, borderRadius: 2, fontSize: Math.round(16 * fs * 0.9) }}>
          {layers[tab] && <Box sx={{ mb: (tab === 'L1' || tab === 'L2' || tab === 'L3') ? 1 : 0 }}>{layers[tab]}</Box>}
          {!layers[tab] && tab === 'L4' && (
            <Typography variant="caption" sx={{ opacity: 0.7 }}>{COPY.tools.layerUnavailable}，请使用其它可用方式。</Typography>
          )}

          {tab === 'L3' && (
            <JudgeBox fs={fs} quiz={quiz} fills={fills} setFills={setFills} code={code} setCode={setCode}
              judging={judging} result={result} judge={judge} review={review} reviewState={reviewState}
              reference={reference} setReference={setReference} revealAvailable={revealAvailable} judgeDone={judgeDone} taskKey={step.taskKey} />
          )}

          {tab === 'L1' || tab === 'L2' ? (
            <QuizArea fs={fs} step={step} tab={tab} quiz={quiz} l2={l2} setL2={setL2} l2check={l2check} chapterL2Enabled={chapterL2Enabled} />
          ) : null}
        </Box>

        {/* 提示链 */}
        {step.hints.length > 0 && (
          <>
            <Button size="small" startIcon={<LightbulbIcon />} endIcon={<ExpandMoreIcon sx={{ transform: showHints ? 'rotate(180deg)' : 'none', transition: '.2s' }} />}
              onClick={() => setShowHints(v => !v)} sx={{ mt: 1 }}>
              {COPY.tools.hints}（{step.hints.length}）
            </Button>
            <Collapse in={showHints}>
              <Box component="ol" sx={{ m: 0.5, pl: 3, fontSize: Math.round(16 * fs * 0.85), color: 'text.secondary' }}>
                {step.hints.map((h, i) => <Box component="li" key={hintKeys[i]} sx={{ mt: 0.5 }}>{h}</Box>)}
              </Box>
            </Collapse>
          </>
        )}

        {/* 干扰项辨析 */}
        {step.distractors.length > 0 && (
          <Box sx={{ mt: 1.5 }}>
            <Typography variant="caption" sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: 'warning.main', fontWeight: 600 }}>
              <WarningAmberIcon sx={{ fontSize: 15 }} /> {COPY.tools.commonMistakes}
            </Typography>
            <Stack spacing={0.5} sx={{ mt: 0.5 }}>
              {step.distractors.map((d, i) => (
                <Typography key={distractorKeys[i]} variant="body2" sx={{ pl: 1, borderLeft: 2, borderColor: 'warning.main', color: 'text.secondary', fontSize: Math.round(14 * fs * 0.82) }}>
                  {d}
                </Typography>
              ))}
            </Stack>
          </Box>
        )}

        {/* 完成 */}
        <Stack direction="row" alignItems="center" spacing={1.5} sx={{ mt: 2 }}>
          {done ? (
            <Chip icon={<CheckCircleIcon />} label={COPY.tools.complete} color="success" variant="outlined" />
          ) : (
            <Tooltip title={locked ? COPY.tools.locked : COPY.tools.markDone}>
              <span>
                <Button variant="contained" size="small" disabled={locked} startIcon={<CheckCircleIcon />}
                  onClick={() => completeStep(step.taskKey, true)}>
                  {COPY.tools.markDone}
                </Button>
              </span>
            </Tooltip>
          )}
          {done && (
            <Button size="small" color="inherit" onClick={() => completeStep(step.taskKey, false)}>{COPY.tools.undoDone}</Button>
          )}
          <Typography variant="caption" color="text.secondary" sx={{ flex: 1 }}>
            {ec || ''}
          </Typography>
        </Stack>
      </CardContent>
    </Card>
  );
});

/* 学习目标的达成标准存于知识点级：通过任务反查（由 Provider 注入的 chapter 数据） */
function useEc(taskKey) {
  const { chapter } = useCourse();
  if (!chapter) return null;
  for (const e of chapter.entries) {
    const s = e.tasks.find(x => x.taskKey === taskKey);
    if (s) {
      /* 达成标准即该知识点的通过条件（exit_check 派生）：随任务卡展示在关卡作答区内，
         与 entryGates 步进器的完成态互补——软门禁记过程态，达成标准说明「学到这里应能做什么」。 */
      const criterion = e.goal;
      return criterion ? `达成标准：${criterion}` : null;
    }
  }
  return null;
}

/* L1/L2 填空作答与 L2 纯规则判定区（挂载点） */
function QuizArea({ fs, step, tab, quiz, l2, setL2, l2check, chapterL2Enabled }) {
  if (tab === 'L2' && !chapterL2Enabled) {
    return <Typography variant="caption" sx={{ display: 'block', mt: 1.5, opacity: 0.7 }}>{COPY.tools.layerUnavailable}，请使用其它可用方式。</Typography>;
  }
  return (
    <Box sx={{ mt: 1.5 }}>
      <BlankAnswer taskKey={step.taskKey} layer={tab} blanks={(quiz?.blanks || []).filter(b => b.layer === tab)} fs={fs} />
      {tab === 'L2' && quiz?.hasL2check && <L2CheckArea fs={fs} l2={l2} setL2={setL2} l2check={l2check} />}
    </Box>
  );
}

function L2CheckArea({ fs, l2, setL2, l2check }) {
  const res = l2.res;
  return (
    <Box sx={{ mt: 1.5, p: 1.5, bgcolor: 'background.paper', color: 'text.primary', border: 1, borderColor: 'divider', borderRadius: 2 }}>
      <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', mb: 1 }}>
        表述自检：按句式要求作答后自检，系统依据关键词与句式规则给出提示。
      </Typography>
      <TextField fullWidth multiline minRows={2} maxRows={6} size="small" value={l2.text}
        onChange={e => setL2(s => ({ ...s, text: e.target.value, res: null }))}
        placeholder="按上方句式要求作答后自检…"
        inputProps={{ maxLength: 2100, style: { fontSize: Math.max(16, 13 * fs) } }} />
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1 }}>
        <Button size="small" variant="contained" color="primary" disabled={l2.checking || !l2.text.trim()} onClick={l2check}>
          {l2.checking ? COPY.exercise.submitting : COPY.exercise.submit}
        </Button>
        {res && res.supported === false && <Chip size="small" label={COPY.exercise.selfCheck} variant="outlined" />}
        {res && res.supported && <Chip size="small" label={res.passed ? COPY.exercise.correct : COPY.exercise.wrong} color={res.passed ? 'success' : 'warning'} />}
        {l2.err && <Typography variant="caption" color="error.main">{l2.err}</Typography>}
      </Stack>
      {res && res.supported && !res.passed && (
        <Box sx={{ mt: 1, fontSize: 12, color: 'text.secondary' }}>
          {res.missing?.length > 0 && <div>缺少关键词：{res.missing.join('、')}</div>}
          {res.excluded?.length > 0 && <div>出现不应出现的表述：{res.excluded.join('、')}</div>}
          {res.failedSegment && <div>第 {res.failedSegment.index + 1} 个片段未按序出现：{res.failedSegment.content}</div>}
          {res.matchHint && <div>{res.matchHint}</div>}
        </Box>
      )}
    </Box>
  );
}

/* L3 判卷区：关卡（骨架挖空逐位填写）/ 自由实验 双模式 + 实时审查结果 + 参考解析揭示
 *
 * 自由实验模板（design FE-2，QA-05-frontend-003 同源撞车收口）：`example : True := True.intro`
 * —— Lean core 恒可编译，且与题库全部挖空答案 / 候选项 / 参考答案零逐字重合
 * （旧模板的 `by norm_num` 是 4 道题的挖空答案；防回归守卫见
 *   tools/qa/lanes/frontend/qa-frontend-scratch-template-guard.mjs）。 */
const SCRATCH_TEMPLATE = '-- 自由实验：编译通过即判卷通过\nexample : True := True.intro\n';

function JudgeBox({ fs, quiz, fills, setFills, code, setCode, judging, result, judge, review, reviewState, reference, setReference, revealAvailable, judgeDone, taskKey }) {
  const reveal = () => api.viewReveal(taskKey).then(r => setReference(r.reference)).catch(() => {});
  /* 列表键取条目内容（与顺序无关），不用数组下标 */
  const diagnosticKeys = stableKeys((review?.diagnostics || []).slice(0, 12), d => `${d.line}-${d.column}-${d.message}`);
  const walkthroughKeys = stableKeys(reference?.walkthrough || [], w => String(w));
  if (!quiz) {
    return <Typography variant="caption" sx={{ display: 'block', mt: 1.5, color: 'text.secondary' }}>{COPY.common.loading}</Typography>;
  }
  return (
    <Box sx={{ mt: 1.5, p: 1.5, bgcolor: 'background.paper', color: 'text.primary', border: 1, borderColor: 'divider', borderRadius: 2 }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1, flexWrap: 'wrap', rowGap: 0.5 }}>
        <Chip size="small" label={quiz.mode === 'level' ? '填空式证明' : '自由练习'} color={quiz.mode === 'level' ? 'primary' : 'default'} variant="outlined" />
        <Typography variant="caption" color="text.secondary">
          提交后将在本机进行判定{quiz.taskText ? ` · ${quiz.taskText}` : ''}
        </Typography>
      </Stack>

      {quiz.mode === 'level' ? (
        <>
          <Box component="pre" sx={{ p: 1, bgcolor: 'code.panelBg', color: 'code.panelFg', borderRadius: 1, fontSize: 12, fontFamily: 'Consolas, "Cascadia Mono", monospace', overflowX: 'auto', m: 0, whiteSpace: 'pre-wrap' }}>
            {quiz.skeleton}
          </Box>
          <Stack spacing={1} sx={{ mt: 1 }}>
            {(quiz.holes || []).map(h => {
              const failed = result?.level?.failedHoles?.some(x => x.key === h.key);
              return (
                <Box key={h.key}>
                  <TextField fullWidth multiline minRows={1} maxRows={4} size="small" value={fills[h.key] ?? ''}
                    onChange={e => setFills(f => ({ ...f, [h.key]: e.target.value }))}
                    placeholder={h.prompt ? h.prompt : '在此填写'}
                    inputProps={{ style: { fontFamily: 'Consolas, "Cascadia Mono", monospace', fontSize: Math.max(16, 13 * fs) } }}
                    error={failed}
                    helperText={failed ? '此处填写未通过，请修改后重试' : null}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'code.panelBg', color: 'code.panelFg', fontFamily: 'Consolas, monospace', borderRadius: 1 } }} />
                </Box>
              );
            })}
          </Stack>
        </>
      ) : (
        <>
          <TextField
            fullWidth multiline minRows={4} maxRows={12} value={code}
            onChange={e => setCode(e.target.value)}
            placeholder={SCRATCH_TEMPLATE}
            InputProps={{ sx: { fontFamily: 'Consolas, "Cascadia Mono", monospace', fontSize: Math.max(16, 13 * fs), bgcolor: 'code.panelBg', color: 'code.panelFg', borderRadius: 1 } }}
          />
          {!code && (
            <Button size="small" sx={{ mt: 1 }} onClick={() => setCode(SCRATCH_TEMPLATE)}>填入示例</Button>
          )}
        </>
      )}

      <Stack direction="row" spacing={1} sx={{ mt: 1 }} alignItems="center" flexWrap="wrap" rowGap={0.5}>
        <Button variant="contained" size="small" color="secondary" disabled={judging || (quiz.mode === 'level' ? false : !code.trim())} onClick={judge}>
          {judging ? COPY.exercise.submitting : COPY.exercise.submit}
        </Button>
        {result && (
          <Chip size="small"
            label={result.status === 429 ? '判卷排队中' : result.ok ? `编译通过（${(result.ms / 1000).toFixed(1)}s）` : '编译失败'}
            color={result.status === 429 ? 'warning' : result.ok ? 'success' : 'error'} />
        )}
        {result?.level && (
          <Chip size="small" label={result.level.passed ? '已通过' : result.level.reason === 'compile' ? '未通过（编译失败）' : '未通过（填写不匹配）'}
            color={result.level.passed ? 'success' : 'warning'} variant={result.level.passed ? 'filled' : 'outlined'} />
        )}
        {reviewState !== 'idle' && (
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            {reviewState === 'requesting' ? '正在检查…' : reviewState === 'debouncing' ? '输入停顿后自动检查' : review?.stale ? '结果已过期（修改后自动复查）' : ''}
          </Typography>
        )}
        {revealAvailable && !reference && (
          <Button size="small" startIcon={<VisibilityIcon />} onClick={reveal}>查看参考答案与解析</Button>
        )}
      </Stack>

      {result?.level?.passed === true && (
        <Typography variant="caption" sx={{ display: 'block', mt: 0.5, color: 'success.main' }}>
          已通过！可继续阅读讲解并完成学习目标。
        </Typography>
      )}

      {review && review.diagnostics?.length > 0 && (
        <Box sx={{ mt: 1, p: 1, bgcolor: 'code.panelBg', borderRadius: 1, fontSize: 12, fontFamily: 'Consolas, monospace', overflowX: 'auto' }}>
          {review.diagnostics.slice(0, 12).map((d, i) => (
            <div key={diagnosticKeys[i]} style={{ color: d.level === 'error' ? 'var(--code-err)' : d.level === 'warning' ? 'var(--code-warn)' : 'inherit' }}>
              {d.level === 'error' ? '✖' : '▲'} 第 {d.line} 行第 {d.column} 列：{d.message.slice(0, 160)}
            </div>
          ))}
          {(review.goal?.hasSorry || review.goal?.hasOpenGoals) && (
            <div style={{ color: 'var(--code-warn)' }}>
              {review.goal.hasSorry ? '证明尚未完成' : ''}{review.goal.hasOpenGoals ? ' · 仍有待解决的目标' : ''}
            </div>
          )}
        </Box>
      )}

      {result && (
        <Box component="pre" sx={{ mt: 1, p: 1, maxHeight: 200, overflow: 'auto', fontSize: 12, fontFamily: 'Consolas, monospace', bgcolor: 'code.panelBg', color: result.ok ? 'code.ok' : 'code.err', borderRadius: 1, m: 0, whiteSpace: 'pre-wrap' }}>
          {result.output}
        </Box>
      )}

      {reference && (
        <Collapse in sx={{ mt: 1 }}>
          <Typography variant="caption" sx={{ fontWeight: 600, display: 'block', mb: 0.5 }}>参考答案：</Typography>
          <Box component="pre" sx={{ p: 1, bgcolor: 'code.panelBg', color: 'code.panelFg', borderRadius: 1, fontSize: 12, fontFamily: 'Consolas, monospace', overflowX: 'auto', m: 0, whiteSpace: 'pre-wrap' }}>
            {reference.code}
          </Box>
          <Typography variant="caption" sx={{ fontWeight: 600, display: 'block', mt: 1, mb: 0.5 }}>逐段解析：</Typography>
          <Box component="ol" sx={{ m: 0, pl: 3, fontSize: 12, color: 'text.secondary' }}>
            {reference.walkthrough.map((w, i) => <li key={walkthroughKeys[i]} style={{ marginTop: 2 }}>{w}</li>)}
          </Box>
        </Collapse>
      )}
    </Box>
  );
}
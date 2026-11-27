import React, { useEffect, useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Container from '@mui/material/Container';
import Typography from '@mui/material/Typography';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Chip from '@mui/material/Chip';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import MenuBookOutlinedIcon from '@mui/icons-material/MenuBookOutlined';
import { useCourse, useView } from '../course-store.jsx';
import { TaskCard } from './TaskCard.jsx';
import { TeachingModeSwitch } from './TeachingModeSwitch.jsx';
import { chapterTaskGates } from '../gates.js';
import { COPY } from '../content/copy.js';
import { RADIUS } from '../theme.js';

/* 练习视图（v1.6）
 *
 * 只承载证明任务：章节任务清单（1 个学习任务 + N 个证明任务）。
 * 每道任务标注其所属教学层与关联教材单元，可一键回到教材对应位置。
 * 不承载教材正文——教材属学习视图，二者由双向锚点串联。
 */
export function PracticeView() {
  const { chapter, chapterKey, plan, progress, fontScale, refreshPlan } = useCourse();
  const { setView, setFocusUnitKey } = useView();
  const [mode, setMode] = useState('auto');
  const fs = [1, 1.08, 1.18][fontScale];

  /* 进入练习视图时取该章最新任务清单（阅读计数等随关卡变化更新） */
  useEffect(() => { refreshPlan(chapterKey); }, [chapterKey, refreshPlan]);   // eslint-disable-line

  /* 任务清单只给任务键与层；提示链、干扰项、各层文本等取自章节的完整任务对象 */
  const stepByKey = useMemo(() => {
    const m = new Map();
    for (const e of chapter?.entries || []) for (const t of e.tasks || []) m.set(t.taskKey, t);
    return m;
  }, [chapter]);

  const entryOf = useMemo(() => {
    const m = new Map();
    for (const e of chapter?.entries || []) for (const t of e.tasks || []) m.set(t.taskKey, e.entryKey);
    return m;
  }, [chapter]);

  const tasks = useMemo(() => (plan?.proofTasks || [])
    .map(pt => {
      const step = stepByKey.get(pt.taskKey);
      return step
        ? { ...step, designatedLayer: pt.layer, difficulty: pt.difficulty, unitKey: pt.unitKey, unitTitle: pt.unitTitle, hasQuiz: pt.hasQuiz }
        : null;
    })
    .filter(Boolean), [plan, stepByKey]);

  /* 解锁口径：同一知识点内，前序**已编排**的任务未完成时锁定（不计入未编排的折叠子步骤） */
  const lockedMap = useMemo(() => {
    const m = new Map();
    tasks.forEach((t, i) => {
      const e = entryOf.get(t.taskKey);
      const blocked = tasks.slice(0, i)
        .some(p => entryOf.get(p.taskKey) === e && !progress[p.taskKey]?.done);
      m.set(t.taskKey, blocked);
    });
    return m;
  }, [tasks, entryOf, progress]);

  const gs = chapterTaskGates({ plan });
  const study = plan?.studyTask;
  const noPlan = !plan || plan.availability !== 'ok';

  return (
    <Container maxWidth="md" sx={{ py: 3, px: { xs: 2, md: 3 } }}>
      <Typography variant="h5" component="h1">{chapter?.title}</Typography>

      {/* 本章任务概览 */}
      <Stack direction="row" spacing={1} sx={{ mt: 1, flexWrap: 'wrap', rowGap: 1 }}>
        <Chip size="small" variant="outlined" label={COPY.chapter.studyTaskLabel} color={study?.done ? 'success' : 'default'} />
        <Chip size="small" variant="outlined" label={COPY.chapter.proofTasksLabel} color={gs.gates.find(g => g.key === 'proof')?.done ? 'success' : 'default'} />
        {study && <Chip size="small" variant="outlined" label={COPY.chapter.studyProgress.replace('{done}', study.readCount).replace('{total}', study.unitCount)} />}
        {plan?.counts?.proof > 0 && (
          <Chip size="small" variant="outlined"
            label={COPY.chapter.proofProgress.replace('{done}', plan.counts.proofDone).replace('{total}', plan.counts.proofTotal)} />
        )}
      </Stack>

      {noPlan ? (
        <Paper variant="outlined" sx={{ mt: 3, p: 3, textAlign: 'center', color: 'text.secondary', borderRadius: `${RADIUS.l}px` }}>
          {COPY.chapter.noPlan}
        </Paper>
      ) : (
        <>
          {/* 学习任务状态卡（本章唯一的学习任务） */}
          <Paper id="study-task" variant="outlined" sx={{ mt: 3, p: 2.5, borderRadius: `${RADIUS.l}px` }}>
            <Stack direction="row" spacing={1.5} alignItems="center" sx={{ flexWrap: 'wrap', rowGap: 1 }}>
              <Typography variant="subtitle2" sx={{ flex: 1, minWidth: 160 }}>{COPY.chapter.studyTaskLabel}</Typography>
              {study?.done && <Chip size="small" icon={<CheckCircleIcon />} label={COPY.chapter.studyDone} color="success" variant="outlined" />}
              <Button size="small" variant="outlined" startIcon={<MenuBookOutlinedIcon />}
                onClick={() => { setFocusUnitKey(null); setView('study'); }}>
                {COPY.chapter.switchToStudy}
              </Button>
            </Stack>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              {study?.summary}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
              {study?.done ? COPY.chapter.practiceIntro : COPY.chapter.practiceIntroPending}
            </Typography>
          </Paper>

          <Divider sx={{ my: 3 }} />

          {/* 证明任务（design FE-5：gate-formal=形式化关卡锚点、gate-quiz=理解检查关卡锚点；
              proof-tasks 锚点供 chapterTaskGates 既有消费方使用，保持不变） */}
          <Box id="proof-tasks">
            <Box id="gate-formal" sx={{ scrollMarginTop: '8px' }}>
              <Typography variant="h6" sx={{ mb: 1 }}>{COPY.chapter.proofTasksLabel}</Typography>
            </Box>

            <Box sx={{ mb: 2 }}>
              <TeachingModeSwitch value={mode} onChange={setMode} availableLayers={['L1', 'L2', 'L3']} autoOption />
            </Box>

            {/* 理解检查与形式化判卷同在任务卡作答区（L1/L2 页签与 L3 页签） */}
            <Box id="gate-quiz" sx={{ scrollMarginTop: '8px' }}>
              {tasks.length === 0 ? (
                <Paper variant="outlined" sx={{ p: 3, textAlign: 'center', color: 'text.secondary', borderRadius: `${RADIUS.l}px` }}>
                  {COPY.chapter.noTasks}
                </Paper>
              ) : (
                <Stack spacing={2}>
                  {tasks.map((t, i) => (
                    <React.Fragment key={t.taskKey}>
                      <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', rowGap: 0.5 }}>
                        <Chip size="small" variant="outlined" label={COPY.chapter.layerNames[t.designatedLayer] || t.designatedLayer} />
                        <Chip size="small" variant="outlined" color="default"
                          label={`${COPY.chapter.difficultyLabel} ${t.difficulty}`} />
                        {t.unitTitle && (
                          <Button size="small" variant="text" startIcon={<ArrowBackIcon />}
                            onClick={() => { setFocusUnitKey(t.unitKey); setView('study'); }}>
                            {COPY.chapter.backToUnit}
                          </Button>
                        )}
                      </Stack>
                      <TaskCard step={t} index={i + 1} fs={fs} focusLayer={mode === 'auto' ? t.designatedLayer : mode}
                        locked={lockedMap.get(t.taskKey)} />
                    </React.Fragment>
                  ))}
                </Stack>
              )}
            </Box>
          </Box>
        </>
      )}
    </Container>
  );
}

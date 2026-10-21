import React, { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Container from '@mui/material/Container';
import Typography from '@mui/material/Typography';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Chip from '@mui/material/Chip';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import { useCourse, useView } from '../course-store.jsx';
import { api } from '../api.js';
import { UnitReader } from './UnitReader.jsx';
import { UnitOutline } from './UnitOutline.jsx';
import { COPY } from '../content/copy.js';
import { RADIUS } from '../theme.js';

/* 教材学习视图（v1.6）
 *
 * 只承载教材：单元目录 → 单元正文 → 阅读确认 → 小结自查。
 * 不承载任何证明任务——证明任务属练习视图，二者由双向锚点串联。
 */
export function StudyView() {
  const { chapter, chapterKey, units, fontScale, gates, confirmGate } = useCourse();
  const { setView, focusUnitKey, setFocusUnitKey, currentUnitKey, setCurrentUnitKey, view } = useView();
  const [detail, setDetail] = useState(null);
  const [loadingUnit, setLoadingUnit] = useState(false);

  const unitList = units?.[chapterKey]?.units || [];
  const currentUnit = unitList.find(u => u.unitKey === currentUnitKey) || null;
  const fs = [1, 1.08, 1.18][fontScale];

  /* 切章时定位到第一个单元（当前位置存于 store，跨视图切换保持） */
  useEffect(() => {
    if (!unitList.length) { setCurrentUnitKey(null); return; }
    setCurrentUnitKey(prev => (prev && unitList.some(u => u.unitKey === prev)) ? prev : unitList[0].unitKey);
  }, [chapterKey, units, setCurrentUnitKey]);   // eslint-disable-line

  /* 从练习视图回教材时定位到指定单元：正文换单元后把单元正文顶端对齐到视口顶端。
     教材视图当前不可见时（如「去做本章练习」只记锚点、不改滚动）不得动共享滚动容器。 */
  useEffect(() => {
    if (!focusUnitKey) return;
    if (unitList.some(u => u.unitKey === focusUnitKey)) {
      setCurrentUnitKey(focusUnitKey);
      setFocusUnitKey(null);
      if (view !== 'study') return;
      setTimeout(() => {
        const reader = document.getElementById('unit-reader');
        const sc = document.getElementById('study-scroll');
        if (!reader || !sc) return;
        sc.scrollTop += reader.getBoundingClientRect().top - sc.getBoundingClientRect().top - 8;
      }, 0);
    }
  }, [focusUnitKey, unitList, setFocusUnitKey, view]);

  useEffect(() => {
    if (!currentUnitKey) { setDetail(null); return; }
    setLoadingUnit(true);
    api.unitDetail(chapterKey, currentUnitKey)
      .then(setDetail).catch(() => setDetail(null)).finally(() => setLoadingUnit(false));
  }, [chapterKey, currentUnitKey]);

  const gotoUnit = delta => {
    const i = unitList.findIndex(u => u.unitKey === currentUnitKey);
    const j = i + delta;
    if (j >= 0 && j < unitList.length) setCurrentUnitKey(unitList[j].unitKey);
  };

  /* 阅读确认以单元为口径；单元清单已带服务端计算的已读态（含旧口径兼容） */
  const readDone = !!currentUnit && (!!gates[`${currentUnit.unitKey}::read`] || !!currentUnit.read);
  const summaryDone = !!currentUnit && !!gates[`${currentUnit.unitKey}::summary`];
  const readCount = unitList.filter(u => u.read || gates[`${u.unitKey}::read`]).length;

  return (
    <Container maxWidth="md" sx={{ py: 3, px: { xs: 2, md: 3 } }}>
      <Typography variant="h5" component="h1">{chapter?.title || COPY.chapter.chapterEmpty}</Typography>
      <Stack direction="row" spacing={1} sx={{ mt: 1, flexWrap: 'wrap', rowGap: 1 }}>
        <Chip size="small" variant="outlined" label={COPY.chapter.studyTaskLabel} />
        <Chip size="small" variant="outlined" color={readCount === unitList.length && unitList.length > 0 ? 'success' : 'default'}
          label={COPY.chapter.studyProgress.replace('{done}', readCount).replace('{total}', unitList.length)} />
      </Stack>

      <Box sx={{ mt: 3 }}>
        <UnitOutline units={unitList} currentUnitId={currentUnitKey} onSelect={setCurrentUnitKey} />
        <UnitReader detail={detail} loading={loadingUnit} error={false}
          onPrev={() => gotoUnit(-1)} onNext={() => gotoUnit(1)} />
      </Box>

      {/* 阅读确认与小结自查 */}
      {currentUnit && (
        <Paper variant="outlined" sx={{ mt: 3, p: 2.5, borderRadius: `${RADIUS.l}px` }}>
          <Stack direction="row" spacing={1.5} alignItems="center" sx={{ flexWrap: 'wrap', rowGap: 1 }}>
            <Button size="small" variant={readDone ? 'outlined' : 'contained'}
              startIcon={readDone ? <CheckCircleIcon fontSize="small" /> : undefined}
              onClick={() => confirmGate(currentUnit.unitKey, 'read', !readDone)}>
              {readDone ? COPY.chapter.readDone : COPY.chapter.readConfirm}
            </Button>
            {!readDone && <Typography variant="caption" color="text.secondary">{COPY.chapter.readHint}</Typography>}
          </Stack>
          <Divider sx={{ my: 1.5 }} />
          <Stack direction="row" spacing={1.5} alignItems="center" sx={{ flexWrap: 'wrap', rowGap: 1 }}>
            <Button size="small" variant={summaryDone ? 'outlined' : 'contained'}
              startIcon={summaryDone ? <CheckCircleIcon fontSize="small" /> : undefined}
              onClick={() => confirmGate(currentUnit.unitKey, 'summary', !summaryDone)}>
              {summaryDone ? COPY.chapter.summaryDone : COPY.chapter.summaryConfirm}
            </Button>
            {!summaryDone && <Typography variant="caption" color="text.secondary">{COPY.chapter.summaryHint}</Typography>}
          </Stack>
        </Paper>
      )}

      {/* 通往练习视图（携带当前单元位置） */}
      <Box sx={{ mt: 3, display: 'flex', justifyContent: 'flex-end' }}>
        <Button variant="contained" endIcon={<ArrowForwardIcon />}
          onClick={() => { setFocusUnitKey(currentUnitKey); setView('practice'); }}>
          {COPY.chapter.switchToPractice}
        </Button>
      </Box>
    </Container>
  );
}

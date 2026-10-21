import React, { useEffect } from 'react';
import Box from '@mui/material/Box';
import Container from '@mui/material/Container';
import Typography from '@mui/material/Typography';
import Paper from '@mui/material/Paper';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import Chip from '@mui/material/Chip';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import { useCourse } from '../course-store.jsx';
import { api } from '../api.js';
import { UnitReader } from './UnitReader.jsx';
import { LogicExercise } from './LogicExercise.jsx';
import { GateStepper } from './GateStepper.jsx';
import { logicUnitGates } from '../gates.js';
import { COPY } from '../content/copy.js';

/* 逻辑入门段（v1.6 起独立成页）
 *
 * 该段不使用 Lean：呈现教材单元与练习，并按「阅读确认 → 完成练习」两关串联。
 * 它是「学习与练习分离」的既有范式，与分析段的双视图结构相互独立。 */
export function LogicPane() {
  const { path, logicProgress, refreshLogicProgress, setEntrySegment, gates, confirmGate } = useCourse();
  const [unitsData, setUnitsData] = React.useState(null);
  const [current, setCurrent] = React.useState(null);
  const [detail, setDetail] = React.useState(null);
  const [loadingUnit, setLoadingUnit] = React.useState(false);

  const reloadUnits = React.useCallback(() => api.logicUnits().then(setUnitsData).catch(() => setUnitsData({ units: [] })), []);
  useEffect(() => { reloadUnits(); }, [reloadUnits]);
  useEffect(() => {
    if (unitsData?.units?.length && !current) setCurrent(unitsData.units[0].unitId);
  }, [unitsData]);  // eslint-disable-line

  const unit = unitsData?.units?.find(u => u.unitId === current);
  const nextSeg = path?.segments?.find(s => s.key === 'lean');

  useEffect(() => {
    if (!unit?.unitKey) { setDetail(null); return; }
    setLoadingUnit(true);
    api.unitDetail('logic', unit.unitKey).then(setDetail).catch(() => setDetail(null)).finally(() => setLoadingUnit(false));
  }, [unit?.unitKey]);

  const gs = unit ? logicUnitGates({ unit, gates }) : null;
  const readGate = gs?.gates.find(g => g.key === 'read');
  const jumpGate = g => document.getElementById(g.anchor)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const gotoUnit = delta => {
    const list = unitsData?.units || [];
    const i = list.findIndex(u => u.unitId === current);
    const j = i + delta;
    if (j >= 0 && j < list.length) setCurrent(list[j].unitId);
  };

  return (
    <Container maxWidth="md" sx={{ py: 3, px: { xs: 2, md: 3 } }}>
      <Typography variant="h5" component="h1">{COPY.guide.entryLogic.title}</Typography>
      <Typography variant="body2" sx={{ mt: 0.5, color: 'text.secondary' }}>{COPY.guide.logicPrimer}</Typography>
      <Divider sx={{ my: 2 }} />

      <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1, mb: 2 }}>
        {(unitsData?.units || []).map(u => {
          const ust = logicUnitGates({ unit: u, gates });
          return (
            <Chip key={u.unitId} label={`${u.order}. ${u.title}${ust.unitDone ? ' ✓' : ''}`}
              variant={u.unitId === current ? 'filled' : 'outlined'}
              color={ust.unitDone ? 'success' : u.unitId === current ? 'primary' : 'default'}
              onClick={() => setCurrent(u.unitId)} sx={{ height: 30 }} />
          );
        })}
      </Stack>
      {gs && <GateStepper state={gs} onJump={jumpGate} />}
      {unit && (
        <>
          <Typography variant="h6" sx={{ mb: 1 }}>{unit.title}</Typography>
          {unit.objectives?.length > 0 && (
            <Box component="ul" sx={{ m: 0, mb: 2, pl: 3 }}>
              {unit.objectives.map((o, i) => <Typography component="li" variant="body2" key={i} color="text.secondary">{o}</Typography>)}
            </Box>
          )}
          {/* 讲解阅读区（五部分正文，与章节页同一呈现） */}
          {unit.unitKey && (
            <Box id="gate-read" sx={{ mb: 2, scrollMarginTop: '8px' }}>
              <UnitReader detail={detail} loading={loadingUnit} error={false}
                onPrev={() => gotoUnit(-1)} onNext={() => gotoUnit(1)} />
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1.5 }}>
                <Button size="small" variant={readGate?.done ? 'outlined' : 'contained'}
                  onClick={() => unit.unitKey && confirmGate(unit.unitKey, 'read', !readGate?.done)}>
                  {readGate?.done ? '已确认阅读（点击撤销）' : '我已读完本单元讲解'}
                </Button>
                {!readGate?.done && <Typography variant="caption" color="text.secondary">建议先阅读讲解再作答，不强制阻断</Typography>}
              </Stack>
            </Box>
          )}
          {/* 练习区 */}
          <Box id="gate-exercises" sx={{ scrollMarginTop: '8px' }}>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>练习</Typography>
            <LogicExercise unitId={unit.unitId} onJudged={() => { refreshLogicProgress(); reloadUnits(); }} />
          </Box>
        </>
      )}
      {logicProgress && (
        <Paper variant="outlined" sx={{ mt: 3, p: 2, borderRadius: '12px' }}>
          <Typography variant="body2">
            {COPY.exercise.accuracyLabel}：{logicProgress.total ? Math.round(logicProgress.accuracy * 100) : 0}%（{logicProgress.correct}/{logicProgress.total}）
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {logicProgress.segmentDone ? COPY.guide.segmentDone : COPY.guide.notBlocking}
          </Typography>
          {nextSeg && (
            <Button size="small" variant="outlined" sx={{ mt: 1, minHeight: 44 }} onClick={() => setEntrySegment?.(nextSeg.key)}>
              {COPY.guide.enterNext}：{nextSeg.title}
            </Button>
          )}
        </Paper>
      )}
    </Container>
  );
}

import React from 'react';
import Stepper from '@mui/material/Stepper';
import Step from '@mui/material/Step';
import StepButton from '@mui/material/StepButton';
import StepLabel from '@mui/material/StepLabel';
import Typography from '@mui/material/Typography';

/* 多关卡串联进度条（软门禁）：显示各关卡完成态，点击滚动到对应区块；不禁用、不阻断任何操作。 */
export function GateStepper({ state, onJump }) {
  if (!state || !state.gates.length) return null;
  const firstOpen = state.gates.findIndex(g => !g.done);
  return (
    <Stepper nonLinear alternativeLabel activeStep={firstOpen === -1 ? state.gates.length : firstOpen} sx={{ mt: 1, mb: 1 }}>
      {state.gates.map(g => (
        <Step key={g.key} completed={g.done}>
          <StepButton color="inherit" onClick={() => onJump?.(g)}>
            <StepLabel>
              <Typography variant="caption" component="span" sx={{ fontWeight: g.done ? 400 : 600 }}>{g.label}</Typography>
            </StepLabel>
          </StepButton>
        </Step>
      ))}
    </Stepper>
  );
}

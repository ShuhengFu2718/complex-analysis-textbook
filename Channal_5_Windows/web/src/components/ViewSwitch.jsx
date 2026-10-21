import React from 'react';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import SchoolOutlinedIcon from '@mui/icons-material/SchoolOutlined';
import AssignmentOutlinedIcon from '@mui/icons-material/AssignmentOutlined';
import { COPY } from '../content/copy.js';

/* 视图切换（v1.6）：教材学习 / 练习 两个相互独立的视图。
 * 二者共享同一份学习进度、作答与关卡状态，切换不重置、不阻断。 */
export function ViewSwitch({ view, onChange, proofCount = 0 }) {
  return (
    <ToggleButtonGroup size="small" exclusive value={view} onChange={(_e, v) => v && onChange(v)}
      aria-label="视图" sx={{ mb: 1 }}>
      <ToggleButton value="study" sx={{ minHeight: 44, px: 1.5 }}>
        <SchoolOutlinedIcon fontSize="small" sx={{ mr: 0.75 }} />
        {COPY.chapter.studyTab}
      </ToggleButton>
      <ToggleButton value="practice" sx={{ minHeight: 44, px: 1.5 }}>
        <AssignmentOutlinedIcon fontSize="small" sx={{ mr: 0.75 }} />
        {COPY.chapter.practiceTab}
        {proofCount > 0 ? `（${proofCount}）` : ''}
      </ToggleButton>
    </ToggleButtonGroup>
  );
}

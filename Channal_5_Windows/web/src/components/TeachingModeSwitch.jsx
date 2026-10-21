import React from 'react';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import Box from '@mui/material/Box';
import { COPY } from '../content/copy.js';

/* 教学方式统一切换器（v1.5 任务 5.2）
 *
 * 教学方式不再作为入口维度，而是在同一界面内以按钮切换。三向单源联动：
 *   ① 教材内容区按所选方式重呈现（由单元 supportLayers 决定）；
 *   ② 形式化学习区任务卡的默认聚焦层随之为该方式；
 *   ③ 会话内记忆（当前知识点）。
 * 不可用方式呈禁用态并给出中性说明。切换不回写全局学习方式偏好（单向语义）。
 */

export const MODE_ORDER = ['L1', 'L2', 'L3', 'L4'];
export const MODE_LABEL = { L1: '理解自检', L2: '表述练习', L3: '填空证明', L4: '完整证明' };

/* autoOption：额外提供「按章节安排」选项——各任务按章节编排的层呈现，
   学习者也可统一选一层强制切换（不改变任务编排本身）。 */
export function TeachingModeSwitch({ value, onChange, availableLayers, autoOption = false }) {
  const available = new Set(availableLayers && availableLayers.length ? availableLayers : MODE_ORDER);
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', rowGap: 0.5 }}>
      <Typography variant="caption" color="text.secondary">教学方式</Typography>
      <ToggleButtonGroup size="small" exclusive value={value} onChange={(_e, v) => v && onChange(v)} aria-label="教学方式">
        {autoOption && (
          <ToggleButton value="auto" sx={{ minHeight: 44, px: 1.5 }}>
            <Tooltip title={COPY.chapter.byPlan}>
              <span>{COPY.chapter.byPlan}</span>
            </Tooltip>
          </ToggleButton>
        )}
        {MODE_ORDER.map(l => {
          const dis = !available.has(l);
          return (
            <ToggleButton key={l} value={l} disabled={dis} sx={{ minHeight: 44, px: 1.5 }}>
              <Tooltip title={dis ? COPY.tools.layerUnavailable : `${l} ${MODE_LABEL[l]}`}>
                <span>{l} {MODE_LABEL[l]}</span>
              </Tooltip>
            </ToggleButton>
          );
        })}
      </ToggleButtonGroup>
    </Box>
  );
}
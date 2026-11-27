import React, { useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Paper from '@mui/material/Paper';
import { useCourse } from '../course-store.jsx';
import { COPY } from '../content/copy.js';
import { ALLOW, project } from '../content/purify.js';
import { stableKeys } from '../utils/stable-key.js';
import { RADIUS, VIZ_VARS } from '../theme.js';

/* 教学可视化（任务 6.4 / 8.3）：内联渲染 SVG + 图注 + 元素标注 + 文字替代说明；
   在主题容器注入由色板派生的 CSS 变量（单一颜色源）；渲染失败时回退为文字替代。 */
export function TeachingVisualization({ viz }) {
  const { dark } = useCourse();
  const [failed, setFailed] = useState(false);
  if (!viz) return null;
  const vars = dark ? VIZ_VARS.dark : VIZ_VARS.light;
  /* 第二道前端防线：交给渲染器之前按视图字段白名单投影 */
  const view = project(viz, ALLOW.visualization);
  /* 标注列表键取标注文案（与排序无关），不用数组下标 */
  const labelKeys = stableKeys(view.elementLabels, l => String(l));

  return (
    <Paper variant="outlined" sx={{ p: 2, my: 2, borderRadius: `${RADIUS.l}px`, ...vars }}>
      <Typography variant="subtitle2" sx={{ mb: 1 }}>{COPY.viz.sectionLabel}：{view.title}</Typography>
      {!failed && view.svg ? (
        <Box role="img" aria-label={view.altText || view.caption}
          sx={{ '& svg': { maxWidth: '100%', height: 'auto' }, textAlign: 'center' }}
          dangerouslySetInnerHTML={{ __html: view.svg }} onError={() => setFailed(true)} />
      ) : (
        <Typography variant="body2" color="text.secondary">{COPY.viz.unavailable}</Typography>
      )}
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>{view.caption}</Typography>
      {view.schematic && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>{COPY.viz.schematicNote}</Typography>
      )}
      {view.elementLabels?.length > 0 && (
        <Box component="ul" sx={{ m: 0, mt: 1, pl: 3 }}>
          {view.elementLabels.map((l, i) => (
            <Typography component="li" variant="caption" key={labelKeys[i]} color="text.secondary">{l}</Typography>
          ))}
        </Box>
      )}
      {view.altText && (
        <Typography variant="caption" sx={{ display: 'block', mt: 1, color: 'text.secondary' }}>{view.altText}</Typography>
      )}
    </Paper>
  );
}
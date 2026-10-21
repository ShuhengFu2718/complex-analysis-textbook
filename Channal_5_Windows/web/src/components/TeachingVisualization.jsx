import React, { useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Paper from '@mui/material/Paper';
import { useCourse } from '../course-store.jsx';
import { COPY } from '../content/copy.js';
import { RADIUS, VIZ_VARS } from '../theme.js';

/* 教学可视化（任务 6.4 / 8.3）：内联渲染 SVG + 图注 + 元素标注 + 文字替代说明；
   在主题容器注入由色板派生的 CSS 变量（单一颜色源）；渲染失败时回退为文字替代。 */
export function TeachingVisualization({ viz }) {
  const { dark } = useCourse();
  const [failed, setFailed] = useState(false);
  if (!viz) return null;
  const vars = dark ? VIZ_VARS.dark : VIZ_VARS.light;

  return (
    <Paper variant="outlined" sx={{ p: 2, my: 2, borderRadius: `${RADIUS.l}px`, ...vars }}>
      <Typography variant="subtitle2" sx={{ mb: 1 }}>{COPY.viz.sectionLabel}：{viz.title}</Typography>
      {!failed && viz.svg ? (
        <Box role="img" aria-label={viz.altText || viz.caption}
          sx={{ '& svg': { maxWidth: '100%', height: 'auto' }, textAlign: 'center' }}
          dangerouslySetInnerHTML={{ __html: viz.svg }} onError={() => setFailed(true)} />
      ) : (
        <Typography variant="body2" color="text.secondary">{COPY.viz.unavailable}</Typography>
      )}
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>{viz.caption}</Typography>
      {viz.schematic && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>{COPY.viz.schematicNote}</Typography>
      )}
      {viz.elementLabels?.length > 0 && (
        <Box component="ul" sx={{ m: 0, mt: 1, pl: 3 }}>
          {viz.elementLabels.map((l, i) => (
            <Typography component="li" variant="caption" key={i} color="text.secondary">{l}</Typography>
          ))}
        </Box>
      )}
      {viz.altText && (
        <Typography variant="caption" sx={{ display: 'block', mt: 1, color: 'text.secondary' }}>{viz.altText}</Typography>
      )}
    </Paper>
  );
}
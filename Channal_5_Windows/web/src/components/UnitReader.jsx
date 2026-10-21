import React, { useEffect, useRef } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import { marked } from 'marked';
import renderMathInElement from 'katex/contrib/auto-render';
import 'katex/dist/katex.min.css';
import { COPY } from '../content/copy.js';
import { TeachingVisualization } from './TeachingVisualization.jsx';

marked.setOptions({ gfm: true, breaks: false });

const PART_TITLE = {
  intro: '引入', statement: '严格陈述', explanation: '讲解与推理',
  example: '示例', summary: '要点小结', exercise: '习题与练习',
  lead: '', other: '', body: ''
};

function Markdown({ markdown }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!ref.current) return;
    ref.current.innerHTML = marked.parse(markdown || '');
    try {
      renderMathInElement(ref.current, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '$', right: '$', display: false },
          { left: '\\(', right: '\\)', display: false },
          { left: '\\[', right: '\\]', display: true }
        ],
        ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code']
      });
    } catch { /* 公式渲染失败不影响正文 */ }
  }, [markdown]);
  return <div ref={ref} style={{ lineHeight: 1.85, fontSize: '0.95rem' }} />;
}

/* 单元阅览器：按正文分段呈现单元内容；教材内容默认展开且始终可见 */
export function UnitReader({ detail, loading, error, onPrev, onNext }) {
  if (loading) return <Typography sx={{ p: 4, color: 'text.secondary' }}><CircularProgress size={16} sx={{ mr: 1 }} />{COPY.common.loading}</Typography>;
  if (error) return <Typography sx={{ p: 4, color: 'error.main' }}>{COPY.textbook.loadFailed}</Typography>;
  if (!detail) return null;

  const sections = detail.sections || [];
  const vizes = detail.visualizations || [];

  return (
    <Box component="article" id="unit-reader" sx={{ maxWidth: 760 }}>
      <Typography variant="h6" sx={{ mb: 1 }}>{detail.title}</Typography>
      {sections.map((s, i) => (
        <Box key={i} sx={{ mb: 2.5 }}>
          {PART_TITLE[s.part] && <Typography variant="subtitle2" sx={{ mb: 0.5, color: 'primary.main' }}>{PART_TITLE[s.part]}</Typography>}
          <Markdown markdown={s.markdown} />
        </Box>
      ))}
      {sections.length === 0 && (
        <Markdown markdown={sections.map(x => x.markdown).join('\n\n')} />
      )}

      {vizes.map(v => <TeachingVisualization key={v.vizId} viz={v} />)}

      <Stack direction="row" spacing={1} sx={{ mt: 3 }}>
        <Button size="small" variant="outlined" disabled={!detail.navigation?.prev} onClick={onPrev} sx={{ minHeight: 44 }}>
          上一单元
        </Button>
        <Button size="small" variant="outlined" disabled={!detail.navigation?.next} onClick={onNext} sx={{ minHeight: 44 }}>
          下一单元
        </Button>
      </Stack>
    </Box>
  );
}
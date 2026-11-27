import React, { useEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Alert from '@mui/material/Alert';
import CircularProgress from '@mui/material/CircularProgress';
import { marked } from 'marked';
import renderMathInElement from 'katex/contrib/auto-render';
import 'katex/dist/katex.min.css';
import { COPY } from '../content/copy.js';
import { ALLOW, project, projectList, projectNavigation } from '../content/purify.js';
import { TeachingVisualization } from './TeachingVisualization.jsx';
import { stableKeys } from '../utils/stable-key.js';

marked.setOptions({ gfm: true, breaks: false });

const PART_TITLE = {
  intro: '引入', statement: '严格陈述', explanation: '讲解与推理',
  example: '示例', summary: '要点小结', exercise: '习题与练习',
  lead: '', other: '', body: ''
};

/* 未被 KaTeX 渲染的公式残留：解析失败的公式会保留原始 TeX 文本 */
const MATH_TEXT = /\$\$[^$]+\$\$|\$[^$\n]+\$/;
function hasUnrenderedMath(root) {
  if (!root || typeof document === 'undefined') return false;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    if (node.parentElement?.closest('.katex')) continue;
    if (MATH_TEXT.test(node.nodeValue || '')) return true;
  }
  return false;
}

/* 正文渲染：Markdown 解析失败就地兜底（不交给顶层错误边界接管整页）；
   公式渲染失败留下可见提示（原始 TeX 保留在正文中），不静默吞掉。 */
function Markdown({ markdown }) {
  const ref = useRef(null);
  const [parseError, setParseError] = useState(false);
  const [mathError, setMathError] = useState(false);

  useEffect(() => {
    if (!ref.current) return;
    setParseError(false);
    setMathError(false);
    let html;
    try {
      html = marked.parse(markdown || '');
    } catch {
      /* 解析失败：就地回退为纯文本并给出可见提示 */
      ref.current.textContent = markdown || '';
      setParseError(true);
      return;
    }
    ref.current.innerHTML = html;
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
      if (hasUnrenderedMath(ref.current)) setMathError(true);
    } catch {
      setMathError(true);
    }
  }, [markdown]);

  return (
    <>
      {parseError && <Alert severity="warning" variant="outlined" sx={{ mb: 1 }}>{COPY.textbook.parseFailed}</Alert>}
      {mathError && <Alert severity="warning" variant="outlined" sx={{ mb: 1 }}>{COPY.textbook.formulaFailed}</Alert>}
      <div ref={ref} style={{ lineHeight: 1.85, fontSize: '0.95rem' }} />
    </>
  );
}

/* 单元阅览器：按正文分段呈现单元内容；教材内容默认展开且始终可见 */
export function UnitReader({ detail, loading, error, onPrev, onNext }) {
  if (loading) return <Typography sx={{ p: 4, color: 'text.secondary' }}><CircularProgress size={16} sx={{ mr: 1 }} />{COPY.common.loading}</Typography>;
  if (error) return <Typography sx={{ p: 4, color: 'error.main' }}>{COPY.textbook.loadFailed}</Typography>;
  if (!detail) return null;

  /* 第二道前端防线（QA-01-frontend-008）：交给渲染器之前按视图字段白名单投影，
     白名单外的字段不进入视图（服务端的内部字段不会随渲染流入 DOM）。 */
  const view = project(detail, ALLOW.unitDetail);
  const nav = projectNavigation(detail.navigation);
  const sections = projectList(view.sections, ALLOW.section);
  const vizes = projectList(view.visualizations, ALLOW.visualization);
  /* 分段键取「部分 + 小标题」组合（与排序无关），不用数组下标 */
  const sectionKeys = stableKeys(sections, s => `${s.part || ''}::${s.heading || ''}`);

  return (
    <Box component="article" id="unit-reader" sx={{ maxWidth: 760 }}>
      <Typography variant="h6" sx={{ mb: 1 }}>{view.title}</Typography>
      {sections.map((s, i) => (
        <Box key={sectionKeys[i]} sx={{ mb: 2.5 }}>
          {PART_TITLE[s.part] && <Typography variant="subtitle2" sx={{ mb: 0.5, color: 'primary.main' }}>{PART_TITLE[s.part]}</Typography>}
          <Markdown markdown={s.markdown} />
        </Box>
      ))}
      {sections.length === 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ display: 'block', mb: 2 }}>
          {COPY.textbook.emptyUnit}
        </Typography>
      )}

      {vizes.map(v => <TeachingVisualization key={v.vizId} viz={v} />)}

      <Stack direction="row" spacing={1} sx={{ mt: 3 }}>
        <Button size="small" variant="outlined" disabled={!nav.prev} onClick={onPrev} sx={{ minHeight: 44 }}>
          上一单元
        </Button>
        <Button size="small" variant="outlined" disabled={!nav.next} onClick={onNext} sx={{ minHeight: 44 }}>
          下一单元
        </Button>
      </Stack>
    </Box>
  );
}

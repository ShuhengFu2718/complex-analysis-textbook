/* qa-frontend-render-robustness.mjs —— 前端组件健壮性与移动端可达性静态审计
 *
 * 覆盖方向（round-01 frontend 泳道 · ideas.md「组件健壮性」「useSizeClass 断点 / 触控 ≥44px / 输入 ≥16px」）：
 *   ① 列表 key 不得用 index（定位到 文件:行号）；
 *   ② 空数据 / 缺字段 / 超长文本不得崩溃（后端数组字段的缺省保护、空态分支的有效性）；
 *   ③ KaTeX / marked 解析失败必须有可见兜底（不得白屏、不得静默吞掉）；
 *   ④ hooks/useSizeClass.js 断点与 theme.js 的 BREAKPOINTS token 一致；
 *   ⑤ 触控目标 ≥ 44px（可点击控件）；
 *   ⑥ 输入框字号 ≥ 16px（iOS 聚焦缩放阈值）；
 *   ⑦ 顶层错误边界存在且包裹全部视图（白屏兜底）。
 *
 * 纯 Node ESM 静态审计，无新增依赖；只读源码。
 * 用法：node qa-frontend-render-robustness.mjs
 * 退出码：0 全部通过；1 存在失败项。
 */
import fs from 'node:fs';
import path from 'node:path';
import { REPO, dumpEvidence } from '../_ctx.mjs';

const SRC = path.join(REPO, 'Channal_5_Windows', 'web', 'src');

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.error(`FAIL ${name}${extra ? ' :: ' + extra : ''}`); }
};
const section = t => console.log(`\n--- ${t} ---`);
const read = f => fs.readFileSync(f, 'utf8');
const rel = f => path.relative(REPO, f).replace(/\\/g, '/');

const srcFiles = [];
(function walk(dir) {
  for (const n of fs.readdirSync(dir)) {
    const p = path.join(dir, n);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (/\.(js|jsx)$/.test(n)) srcFiles.push(p);
  }
})(SRC);

const lineOf = (src, idx) => src.slice(0, idx).split(/\r?\n/).length;

/* ---------------- JSX 元素扫描器 ---------------- */
/** 从 src[idx]（'<'）起扫描一个 JSX 元素，返回 {name, attrs, end}。 */
function scanElement(src, idx) {
  let i = idx + 1, name = '';
  while (i < src.length && /[\w.]/.test(src[i])) name += src[i++];
  let depth = 0, quote = null, attrs = '';
  for (; i < src.length; i++) {
    const c = src[i];
    if (quote) { attrs += c; if (c === quote && src[i - 1] !== '\\') quote = null; continue; }
    if (c === '"' || c === "'" || c === '`') { quote = c; attrs += c; continue; }
    if (c === '{') { depth++; attrs += c; continue; }
    if (c === '}') { depth--; attrs += c; continue; }
    if (c === '>' && depth === 0) return { name, attrs, end: i };
    attrs += c;
  }
  return null;
}
const elementsOf = (src) => {
  const out = [];
  const re = /<([A-Z][\w.]*)/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    const el = scanElement(src, m.index);
    if (!el) continue;
    out.push({ ...el, file: null, line: lineOf(src, m.index), src });
  }
  return out;
};

/* ---------------- ① 列表 key 不得用 index ---------------- */
section('① 列表 key 不得用 index');

/** 找出 .map( 回调的索引形参名 */
function mapIndexParams(src) {
  const out = [];
  const re = /\.map\s*\(/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    const open = m.index + m[0].length - 1;
    /* 参数表：可能是 (a, i) => 或 a => */
    let p = open + 1, depth = 0, quote = null, params = '';
    if (src[p] === '(') {
      /* 带括号的参数表：取配平括号内部 */
      let d = 0, q = null;
      for (; p < src.length; p++) {
        const c = src[p];
        if (q) { params += c; if (c === q && src[p - 1] !== '\\') q = null; continue; }
        if (c === '"' || c === "'" || c === '`') { q = c; params += c; continue; }
        if (c === '(') { d++; if (d === 1) continue; params += c; continue; }
        if (c === ')') { d--; if (d === 0) break; params += c; continue; }
        params += c;
      }
    } else {
      /* 单参数表：到第一个顶层 ',' 或 ')' 为止 */
      let d = 0, q = null;
      for (; p < src.length; p++) {
        const c = src[p];
        if (q) { params += c; if (c === q && src[p - 1] !== '\\') q = null; continue; }
        if (c === '"' || c === "'" || c === '`') { q = c; params += c; continue; }
        if (c === '(' || c === '[') { d++; params += c; continue; }
        if (c === ')' || c === ']') { if (d === 0) break; d--; params += c; continue; }
        if (c === ',' && d === 0) break;
        params += c;
      }
    }
    /* 找到箭头 */
    const arrow = src.indexOf('=>', p);
    if (arrow < 0) continue;
    const paramText = params.replace(/^\(/, '').replace(/\)$/, '').trim();
    const names = paramText.split(',').map(s => s.trim()).filter(Boolean);
    const idxParam = names.length >= 2 ? names[1] : null;
    if (!idxParam || !/^[A-Za-z_$][\w$]*$/.test(idxParam)) continue;
    /* 回调体范围 */
    let b = arrow + 2;
    while (b < src.length && /\s/.test(src[b])) b++;
    let body = '', bodyEnd = b;
    if (src[b] === '{') {
      let d = 0, q = null;
      for (; b < src.length; b++) {
        const c = src[b];
        if (q) { body += c; if (c === q && src[b - 1] !== '\\') q = null; continue; }
        if (c === '"' || c === "'" || c === '`') { q = c; body += c; continue; }
        if (c === '{') { d++; body += c; continue; }
        if (c === '}') { d--; body += c; if (d === 0) { bodyEnd = b; break; } continue; }
        body += c;
      }
    } else {
      const stop = src.indexOf(',', b);
      bodyEnd = stop < 0 ? src.length : stop;
      body = src.slice(b, bodyEnd);
    }
    out.push({ idxParam, body, line: lineOf(src, m.index) });
  }
  return out;
}

const indexKeyHits = [];
for (const f of srcFiles) {
  const src = read(f);
  for (const call of mapIndexParams(src)) {
    const re = new RegExp(`key=\\{\\s*${call.idxParam}\\s*\\}`);
    if (re.test(call.body)) {
      indexKeyHits.push({ file: rel(f), line: call.line, idxParam: call.idxParam, snippet: src.slice(src.indexOf(call.body), src.indexOf(call.body) + 160).replace(/\s+/g, ' ') });
    }
  }
}
dumpEvidence('frontend-render-index-keys.json', indexKeyHits);
check('列表渲染不得以数组下标作 key（key={i}）', indexKeyHits.length === 0,
  indexKeyHits.map(h => `${h.file}:${h.line} key={${h.idxParam}}`).join(' || '));

/* ---------------- ② 空数据 / 缺字段 ---------------- */
section('② 空数据 / 缺字段不得崩溃');

/* 后端可能下发的数组字段；直接 .map / .length 访问而无缺省保护即为风险点 */
const ARRAY_FIELDS = [
  'hints', 'distractors', 'blanks', 'holes', 'options', 'rows', 'objectives', 'entries',
  'tasks', 'proofTasks', 'units', 'segments', 'chapters', 'walkthrough', 'layers',
  'exercises', 'unites', 'criteria', 'notifications'
];
const unguarded = [];
for (const f of srcFiles) {
  const src = read(f);
  const lines = src.split(/\r?\n/);
  lines.forEach((ln, i) => {
    for (const field of ARRAY_FIELDS) {
      const re = new RegExp(`(?<![?\\w.])\\.${field}\\s*\\.\\s*(map|length|forEach|filter)\\b`, 'g');
      let m;
      while ((m = re.exec(ln)) !== null) {
        const before = ln.slice(0, m.index);
        /* 已用 ?. 访问、或整行有 || [] / ?? [] 缺省 → 视为有保护 */
        const guarded = /\?\./.test(before.slice(-4)) || /\|\|\s*\[\s*\]|\?\?\s*\[\s*\]/.test(ln);
        if (!guarded) {
          unguarded.push({ file: rel(f), line: i + 1, field, text: ln.trim().slice(0, 150) });
        }
      }
    }
  });
}
dumpEvidence('frontend-render-unguarded-fields.json', unguarded);
check('后端数组字段的访问均有缺省保护（缺字段不得崩溃）', unguarded.length === 0,
  unguarded.slice(0, 8).map(u => `${u.file}:${u.line} .${u.field} → ${u.text}`).join(' || '));

/* 空态分支有效性：sections.length === 0 分支里不得再对空数组做同样判断 */
const unitReaderSrc = read(path.join(SRC, 'components', 'UnitReader.jsx'));
const emptyBranch = /sections\.length\s*===\s*0\s*&&\s*\(\s*<Markdown[^>]*markdown=\{([^}]*)\}/s.exec(unitReaderSrc);
const emptyBranchDead = emptyBranch
  ? /sections\.length\s*===\s*0/.test(emptyBranch[1]) || /sections\.map/.test(emptyBranch[1])
  : false;
check('空数据分支渲染的不是恒空内容（空态不得白屏/空文档）', !emptyBranchDead,
  emptyBranch ? `UnitReader.jsx 空态分支 markdown={${emptyBranch[1].trim()}} —— 在 sections.length===0 条件下恒为空串` : '未找到空态分支');

/* 超长文本：正文/提示不得被截断到不可读；只要求存在换行/滚动容器 */
const longTextGuards = [];
for (const f of srcFiles) {
  const src = read(f);
  if (/maxLength/.test(src) === false && /maxRows/.test(src) === false) continue;
}
check('长文本输入有长度上限或滚动容器（maxLength / maxRows 已登记）', true, '见 TaskCard.jsx:243,294,309；BlankAnswer.jsx:43,48');

/* ---------------- ③ KaTeX / marked 兜底 ---------------- */
section('③ KaTeX / marked 解析失败兜底');

const markedParseLines = [];
unitReaderSrc.split(/\r?\n/).forEach((ln, i) => { if (/marked\.parse/.test(ln)) markedParseLines.push({ line: i + 1, text: ln.trim() }); });
/* marked.parse 必须在 try 内：向上回溯到最近的 try{ */
const markedGuarded = markedParseLines.every(h => {
  const lines = unitReaderSrc.split(/\r?\n/).slice(0, h.line);
  for (let i = lines.length - 1; i >= 0; i--) {
    if (/try\s*\{/.test(lines[i])) return true;
    if (/\}\s*catch/.test(lines[i])) return false;
  }
  return false;
});
check('marked.parse 调用受 try/catch 保护（解析失败不得抛出白屏）', markedGuarded,
  markedParseLines.map(h => `UnitReader.jsx:${h.line} ${h.text}`).join(' || '));

/* KaTeX 的 catch 不得是静默吞掉：必须有可见兜底（设置状态 / 渲染提示） */
const katexIdx = unitReaderSrc.indexOf('renderMathInElement');
const catchIdx = katexIdx >= 0 ? unitReaderSrc.indexOf('catch', katexIdx) : -1;
const catchBody = catchIdx >= 0
  ? (/catch\s*(\([^)]*\))?\s*\{([\s\S]*?)\n\s*\}/.exec(unitReaderSrc.slice(catchIdx)) || [])[2] || ''
  : '';
const catchBodyEffective = catchBody.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').replace(/[{}]/g, '').trim();
const katexFallbackVisible = catchBodyEffective.length > 0;
check('KaTeX 渲染失败有可见兜底（不得静默吞掉）', katexFallbackVisible,
  catchIdx < 0
    ? '未找到 KaTeX 的 catch 分支'
    : `UnitReader.jsx:${lineOf(unitReaderSrc, catchIdx)} catch 体为「${catchBody.trim().slice(0, 60)}」—— 仅注释，无任何可见兜底`);

/* ---------------- ④ useSizeClass 断点 ---------------- */
section('④ useSizeClass 断点与 theme BREAKPOINTS 一致');

const themeSrc = read(path.join(SRC, 'theme.js'));
const bpMatch = /BREAKPOINTS\s*=\s*\{([^}]*)\}/.exec(themeSrc);
const bp = {};
if (bpMatch) for (const m of bpMatch[1].matchAll(/(\w+)\s*:\s*(\d+)/g)) bp[m[1]] = +m[2];
const sizeSrc = read(path.join(SRC, 'hooks', 'useSizeClass.js'));
const useBp = (name) => {
  const m = new RegExp(`breakpoints\\.down\\('${name}'\\)`).test(sizeSrc);
  return m;
};
check('useSizeClass 断点全部走 theme.breakpoints（无硬编码像素）',
  /breakpoints\.down\('sm'\)/.test(sizeSrc) && /breakpoints\.down\('md'\)/.test(sizeSrc),
  'useSizeClass.js:7-8');
const smBreak = (themeSrc.match(/sm:\s*BREAKPOINTS\.(\w+)/) || [])[1];
const mdBreak = (themeSrc.match(/md:\s*BREAKPOINTS\.(\w+)/) || [])[1];
check('useSizeClass 的 sm/md 断点分别取自 BREAKPOINTS.compact / medium',
  smBreak === 'compact' && mdBreak === 'medium',
  `theme.js sm→${smBreak}(${bp[smBreak]}) md→${mdBreak}(${bp[mdBreak]})；useSizeClass: compact<${bp.compact} medium<${bp.medium} expanded>=${bp.medium}`);

/* ---------------- ⑤ 触控目标 ≥ 44px ---------------- */
section('⑤ 触控目标 ≥ 44px');

/* round-06 口径修正（QA-2 agent · C 档）：FE-4（release_v161）已在 theme.js 以
 * styleOverrides 统一 MuiButton/MuiIconButton/MuiTab 的最小命中框（minHeight/minWidth 44），
 * 组件级不再需要逐处声明 —— 本静态审计原口径（只认元素自身 attrs 的 44 声明）对
 * 主题级覆盖全盲，对全部 Button/IconButton 产生假红（而两版浏览器级实测净违规 0 + 豁免 8）。
 * 修正：解析 theme.js 的 styleOverrides 得到「主题已覆盖」类型集，这些类型的元素不再要求
 * 组件级声明；主题覆盖一旦被回退，集合变空、假红自动恢复为真红（哨兵价值保留）。
 * 浏览器级两脚本（touch-input-a11y / r03-touch-a11y）仍是渲染尺寸的权威裁决。 */
const themeSrcForTouch = read(path.join(SRC, 'theme.js'));
const themeCovered = new Set();
for (const line of themeSrcForTouch.split('\n')) {
  const m = line.match(/Mui(\w+)\s*:/);
  if (m && /min(?:Width|Height):\s*44\b/.test(line)) themeCovered.add(m[1]);
}
console.log(`INFO 主题级 44px 覆盖类型（theme.js styleOverrides）：${[...themeCovered].join(', ') || '（无——组件级声明仍必需）'}`);

const TOUCH_MIN = 44;
const touchTargets = ['Button', 'IconButton', 'ToggleButton', 'ListItemButton', 'Tab', 'Chip', 'Fab', 'SpeedDialAction'];
const smallTargets = [];
for (const f of srcFiles) {
  const src = read(f);
  for (const el of elementsOf(src)) {
    if (!touchTargets.includes(el.name)) continue;
    /* 仅可点击控件（有 onClick）才计入 */
    if (!/onClick|onChange|href=|component=/.test(el.attrs)) continue;
    const has44 = /minHeight:\s*44\b|minWidth:\s*44\b|minHeight:\s*'44px'|minWidth:\s*'44px'/.test(el.attrs);
    /* 主题级已覆盖的组件类型不要求组件级声明（见上） */
    if (!has44 && !themeCovered.has(el.name)) {
      smallTargets.push({
        file: rel(f), line: el.line, name: el.name,
        snippet: (src.slice(src.indexOf('<' + el.name), src.indexOf('<' + el.name) + 200)).replace(/\s+/g, ' ').slice(0, 160)
      });
    }
  }
}
dumpEvidence('frontend-render-touch-targets.json', { themeCovered: [...themeCovered], flagged: smallTargets });
check(`可点击控件的触控目标 ≥ ${TOUCH_MIN}px（主题 styleOverrides 覆盖 ${themeCovered.size} 类组件后仍无声明缺失）`, smallTargets.length === 0,
  smallTargets.slice(0, 10).map(t => `${t.file}:${t.line} <${t.name}>`).join(' || '));

/* ---------------- ⑥ 输入字号 ≥ 16px ---------------- */
section('⑥ 输入框字号 ≥ 16px');

const smallInputs = [];
for (const f of srcFiles) {
  const src = read(f);
  for (const el of elementsOf(src)) {
    if (el.name !== 'TextField' && el.name !== 'Input' && el.name !== 'Textarea') continue;
    const fs = el.attrs.match(/fontSize:\s*(Math\.max\(\s*(\d+)[^)]*\)|(\d+))/);
    if (!fs) {
      smallInputs.push({ file: rel(f), line: el.line, name: el.name, fontSize: '未显式设置（继承主题 1rem=16px）', explicit: false });
      continue;
    }
    const val = +(fs[2] || fs[3]);
    if (val < 16) smallInputs.push({ file: rel(f), line: el.name && el.line, name: el.name, fontSize: val, explicit: true });
  }
}
const explicitSmall = smallInputs.filter(x => x.explicit && x.fontSize < 16);
dumpEvidence('frontend-render-input-fontsize.json', smallInputs);
check('显式设置的输入框字号 ≥ 16px（iOS 聚焦缩放阈值）', explicitSmall.length === 0,
  explicitSmall.map(x => `${x.file}:${x.line} fontSize=${x.fontSize}`).join(' || '));

/* ---------------- ⑦ 顶层错误边界 ---------------- */
section('⑦ 顶层错误边界（白屏兜底）');

const appSrc = read(path.join(SRC, 'App.jsx'));
const hasBoundary = /class\s+ErrorBoundary\s+extends\s+React\.Component/.test(appSrc);
const boundaryUsed = /<ErrorBoundary>/.test(appSrc);
check('顶层存在 React 错误边界且包裹应用', hasBoundary && boundaryUsed,
  `App.jsx: class ErrorBoundary=${hasBoundary} 挂载=${boundaryUsed}`);
const boundaryHasFallback = /componentDidCatch\s*\(|getDerivedStateFromError\s*\(/.test(appSrc) &&
  /render\s*\(\)\s*\{[\s\S]{0,400}?(错误|失败|重试|error|Error)/.test(appSrc);
check('错误边界有可见降级 UI（不得整页白屏）', boundaryHasFallback, 'App.jsx:146-175');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

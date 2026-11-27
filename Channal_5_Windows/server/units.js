/* units.js —— 教材单元加载器（tasks §4.1）
 *
 * 加载单元目录（_units/<chapterKey>/index.yaml）与单元正文（<unitId>.qmd）；
 * 独立 5s 签名热重载；单元五部分切分；提供「单元聚合视图」以兼容既有 /api/textbook/:key。
 * 单元标识仅工程侧使用，不下发。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import yaml from 'js-yaml';
import { TEXTBOOK_DIR } from './config.js';

/* 内容根由 config.js 解析（支持发行版布局与仓库布局） */
const UNITS_ROOT = path.join(TEXTBOOK_DIR, '_units');

/* 必备五部分：缺失即记未达标 */
const PARTS = [
  { key: 'intro', heading: '引入' },
  { key: 'statement', heading: '严格陈述' },
  { key: 'explanation', heading: '讲解与推理' },
  { key: 'example', heading: '示例' },
  { key: 'summary', heading: '要点小结' }
];

/* 可选部分：存在即按对应 part 呈现，缺失不影响阅读（v1.6 新增「习题与练习」） */
const OPTIONAL_PARTS = [
  { key: 'exercise', heading: '习题与练习' }
];

const ALL_PARTS = [...PARTS, ...OPTIONAL_PARTS];

let chapters = new Map();   // chapterKey -> { chapterKey, title, segment, order, units[] }
let warnings = [];

function readIndex(chapterKey) {
  const f = path.join(UNITS_ROOT, chapterKey, 'index.yaml');
  if (!fs.existsSync(f)) return null;
  try { return yaml.load(fs.readFileSync(f, 'utf8')); } catch (e) { warnings.push(`${chapterKey}/index.yaml 解析失败：${e.message}`); return null; }
}

function readBody(chapterKey, unitId) {
  const f = path.join(UNITS_ROOT, chapterKey, `${unitId}.qmd`);
  if (!fs.existsSync(f)) return null;
  const raw = fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
  return raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
}

/** 按五部分切分正文；切分失败时整篇作为正文并记告警（不阻断阅读）。 */
export function splitSections(markdown) {
  if (!markdown) return [];
  const lines = markdown.split(/\r?\n/);
  const marks = [];
  lines.forEach((line, i) => {
    const m = line.match(/^##\s+(.+?)\s*$/);
    if (m) marks.push({ i, heading: m[1] });
  });
  if (!marks.length) return [{ part: 'body', heading: '', markdown }];

  const sections = [];
  const lead = lines.slice(0, marks[0].i).join('\n').trim();
  if (lead) sections.push({ part: 'lead', heading: '', markdown: lead });
  marks.forEach((mk, idx) => {
    const end = idx + 1 < marks.length ? marks[idx + 1].i : lines.length;
    const body = lines.slice(mk.i + 1, end).join('\n').trim();
    const matched = ALL_PARTS.find(p => mk.heading.startsWith(p.heading));
    sections.push({ part: matched ? matched.key : 'other', heading: mk.heading, markdown: body });
  });
  return sections;
}

/* 不透明单元键：内部单元标识 unitId 不下发，对外仅以 unitKey 承载（与任务键同一策略） */
const unitKeyOf = unitId => 'u-' + crypto.createHash('sha256').update(String(unitId)).digest('hex').slice(0, 8);

function loadChapter(chapterKey) {
  const idx = readIndex(chapterKey);
  if (!idx || !Array.isArray(idx.units)) return null;
  const units = idx.units
    .slice()
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map(u => {
      const body = readBody(chapterKey, u.unitId);
      const sections = splitSections(body);
      const hasAllParts = PARTS.every(p => sections.some(s => s.part === p.key));
      if (body && !hasAllParts) warnings.push(`${u.unitId} 五部分不完整`);
      return {
        unitId: u.unitId,
        unitKey: unitKeyOf(u.unitId),
        order: u.order ?? 0,
        title: u.title || '',
        objectives: u.objectives || [],
        supportLayers: u.supportLayers || ['L1', 'L2', 'L3', 'L4'],
        entryRefs: u.entryRefs || [],
        markdown: body,
        sections
        /* 可视化绑定**不在此声明**（QA-01-content-014）：单元索引 YAML 里从来没有 `visualizations` 字段，
           这里读出来的恒为空 —— 真正的绑定来自可视化登记（server/viz.js 的 vizIdsForUnit），
           下发侧（index.js 的 /api/view/units/*）也一律用登记口径。
           保留这两个字段会形成「第二个事实源」且恒为假，故移除。 */
      };
    });
  return { chapterKey: idx.chapterKey || chapterKey, title: idx.title || '', segment: idx.segment || null, order: idx.order ?? null, units };
}

function load() {
  warnings = [];
  chapters = new Map();
  if (!fs.existsSync(UNITS_ROOT)) return;
  for (const name of fs.readdirSync(UNITS_ROOT)) {
    const p = path.join(UNITS_ROOT, name);
    if (!fs.statSync(p).isDirectory()) continue;
    const c = loadChapter(name);
    if (c) chapters.set(name, c);
  }
}

function signature() {
  const parts = [];
  if (!fs.existsSync(UNITS_ROOT)) return '';
  for (const name of fs.readdirSync(UNITS_ROOT).sort()) {
    const dir = path.join(UNITS_ROOT, name);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const f of fs.readdirSync(dir).sort()) {
      try { parts.push(`${name}/${f}:${fs.statSync(path.join(dir, f)).mtimeMs}`); } catch { /* ignore */ }
    }
  }
  return parts.join('|');
}

load();
let sig = signature();
setInterval(() => {
  try {
    const s = signature();
    if (s !== sig) { sig = s; load(); console.log('[units] 教材单元变更 -> 已重载'); }
  } catch { /* ignore */ }
}, 5000);

/* ---------------- 对外接口 ---------------- */

export const getChapterUnits = key => chapters.get(key) || null;
export const allChapterKeys = () => [...chapters.keys()];
export const unitWarnings = () => warnings.slice();

/** 按不透明单元键在章内定位单元（对外接口用）。 */
export const findUnitByKey = (chapterKey, unitKey) => {
  const c = chapters.get(chapterKey);
  return c ? (c.units.find(u => u.unitKey === unitKey) || null) : null;
};

/** 单元聚合视图：按索引顺序拼接全章单元正文（兼容既有教材读取）。 */
export function aggregateChapterMarkdown(key) {
  const c = chapters.get(key);
  if (!c) return null;
  const md = c.units
    .filter(u => u.markdown)
    .map(u => `## ${u.title}\n\n${u.markdown}`)
    .join('\n\n');
  return md || null;
}

/** 供前端分段呈现（剥离内部标识）。 */
export const UNIT_PARTS = ALL_PARTS;
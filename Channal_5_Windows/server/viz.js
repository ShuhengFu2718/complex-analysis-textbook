/* viz.js —— 教学可视化加载器与质量门校验（tasks §6.1）
 *
 * 加载 06_可视化/index.yaml 与 assets/*.svg；质量门四项（数学正确性 / 标注完整性 /
 * 可读性 / 增益性）任一项非真即 online=false 且不下发。缺 caption/altText 视为未过门。
 * 独立 5s 签名热重载。
 */
import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { VIZ_DIR as VIZ_ROOT } from './config.js';

/* 内容根由 config.js 解析（支持发行版布局与仓库布局） */
const VIZ_DIR = VIZ_ROOT;
const INDEX = path.join(VIZ_DIR, 'index.yaml');

let items = [];
let blocked = [];

function passGate(it) {
  if (!it.caption || !it.altText) return false;
  const g = it.gate || {};
  return g.mathCorrect === true && g.labeled === true && g.readable === true && g.gainful === true;
}

function load() {
  blocked = [];
  items = [];
  if (!fs.existsSync(INDEX)) return;
  let idx;
  try { idx = yaml.load(fs.readFileSync(INDEX, 'utf8')); } catch (e) { blocked.push({ vizId: '(index)', reason: `解析失败：${e.message}` }); return; }
  const list = Array.isArray(idx) ? idx : (idx?.items || []);
  for (const it of list) {
    if (!passGate(it)) { blocked.push({ vizId: it.vizId, reason: '未通过质量门' }); continue; }
    let svg = '';
    try { svg = fs.readFileSync(path.join(VIZ_DIR, it.asset), 'utf8'); } catch { blocked.push({ vizId: it.vizId, reason: '图形资源不可读' }); continue; }
    items.push({
      vizId: it.vizId, title: it.title || '', caption: it.caption, elementLabels: it.elementLabels || [],
      altText: it.altText, schematic: it.schematic === true, serves: it.serves || {}, svg,
      gate: it.gate
    });
  }
}

function signature() {
  const parts = [];
  for (const dir of [VIZ_DIR, path.join(VIZ_DIR, 'assets')]) {
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).sort()) {
      try { parts.push(`${f}:${fs.statSync(path.join(dir, f)).mtimeMs}`); } catch { /* ignore */ }
    }
  }
  return parts.join('|');
}

load();
let sig = signature();
setInterval(() => {
  try { const s = signature(); if (s !== sig) { sig = s; load(); console.log('[viz] 可视化内容变更 -> 已重载'); } } catch { /* ignore */ }
}, 5000);

export const listVisualizations = () => items;
export const getVisualization = vizId => items.find(v => v.vizId === vizId) || null;
export const blockedVisualizations = () => blocked.slice();
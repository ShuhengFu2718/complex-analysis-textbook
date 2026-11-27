/* qa-content-viz-registry.mjs —— 可视化登记 ↔ 实际文件 ↔ 绑定对象
 *
 * 目标（ideas.md「内容」段第 7 条）：
 *   「可视化登记 ↔ 实际文件 ↔ step id | 计数与实况一致」
 *
 * 规范来源：《可视化登记规范》（§1 schema、§3 质量门四项、§4 资源与配色）
 *   登记值来源 = Channal_5_Windows/v15-registry.json → visualization
 *     · minItems = 10（下限）
 *     · requiredCoverage = 10 项登记覆盖对象
 * 基线（round-00 快照）：total 13 / online 13。
 *
 * 说明：登记条目与「教材单元」通过 serves.units 绑定（不是 step id）；
 *   本脚本按规范校验「登记 ↔ 资产文件 ↔ 教材单元 ↔ 该单元所讲的正式条目（entryRefs）」四层链路。
 */
import fs from 'node:fs';
import path from 'node:path';
import { EVIDENCE_DIR, dumpEvidence, makeAsserter, BASE } from '../_ctx.mjs';
import { VIZ_DIR, UNITS_DIR, IR_DIR, listYaml, readYamlFile, REGISTRY } from './qa-content-lib.mjs';

const A = makeAsserter();

/* ---------------- 登记 ---------------- */
const indexFile = path.join(VIZ_DIR, 'index.yaml');
const doc = readYamlFile(indexFile);
const items = Array.isArray(doc) ? doc : (doc?.items || []);

/* ---------------- 质量门（与 server/viz.js 的 passGate 同口径） ---------------- */
const gatePass = v => !!(v.caption && v.altText && v.gate
  && v.gate.mathCorrect === true && v.gate.labeled === true
  && v.gate.readable === true && v.gate.gainful === true);
const online = items.filter(gatePass);

/* ---------------- 逐条检查 ---------------- */
const bad = {
  dupVizId: [], badVizIdFormat: [], noTitle: [], noCaption: [], noAltText: [], noElementLabels: [],
  noServesUnits: [], assetMissing: [], assetEscape: [], assetNotSvg: [],
  gateNotBool: [], gateFailed: [], svgHexColor: [], svgExternalRef: [],
  unitNotFound: [], unitEntryRefsUnresolved: [], unitBindingConflict: []
};
const seenVizId = new Set();
const assetsDir = path.join(VIZ_DIR, 'assets');
const assetFiles = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir).filter(f => f.endsWith('.svg')).sort() : [];
const declaredAssets = new Set();

/* 教材单元索引 */
const unitIndexById = new Map();
for (const name of fs.readdirSync(UNITS_DIR).sort()) {
  const dir = path.join(UNITS_DIR, name);
  if (!fs.statSync(dir).isDirectory()) continue;
  const f = path.join(dir, 'index.yaml');
  if (!fs.existsSync(f)) continue;
  const d = readYamlFile(f);
  for (const u of d.units || []) unitIndexById.set(u.unitId, { chapterKey: name, unit: u, doc: d });
}
/* proof-ir 条目 */
const irEntryIds = new Set();
for (const f of listYaml(IR_DIR)) {
  const d = readYamlFile(path.join(IR_DIR, f));
  for (const t of d.theorems || []) irEntryIds.add(t.id);
}

for (const v of items) {
  if (seenVizId.has(v.vizId)) bad.dupVizId.push(v.vizId);
  seenVizId.add(v.vizId);
  if (!/^viz-\d{4}$/.test(String(v.vizId || ''))) bad.badVizIdFormat.push(String(v.vizId));
  if (!v.title) bad.noTitle.push(v.vizId);
  if (!v.caption) bad.noCaption.push(v.vizId);
  if (!v.altText) bad.noAltText.push(v.vizId);
  if (!Array.isArray(v.elementLabels) || !v.elementLabels.length) bad.noElementLabels.push(v.vizId);
  for (const g of ['mathCorrect', 'labeled', 'readable', 'gainful']) {
    if (typeof v.gate?.[g] !== 'boolean') bad.gateNotBool.push(`${v.vizId}.gate.${g}`);
  }
  if (!gatePass(v)) bad.gateFailed.push(v.vizId);
  /* 资产 */
  const asset = String(v.asset || '');
  declaredAssets.add(path.basename(asset));
  if (!asset) bad.assetMissing.push(`${v.vizId}（未声明 asset）`);
  else {
    if (asset.includes('..') || path.isAbsolute(asset)) bad.assetEscape.push(`${v.vizId} asset=${asset}`);
    const p = path.join(VIZ_DIR, asset);
    if (!fs.existsSync(p)) bad.assetMissing.push(`${v.vizId} asset=${asset}`);
    else {
      if (!asset.endsWith('.svg')) bad.assetNotSvg.push(`${v.vizId} asset=${asset}`);
      const svg = fs.readFileSync(p, 'utf8');
      const hex = [...svg.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map(m => m[0]);
      if (hex.length) bad.svgHexColor.push(`${v.vizId}: ${hex.join(',')}`);
      const ext = [...svg.matchAll(/https?:\/\/[^"')\s]+/g)].map(m => m[0])
        .filter(u => !/^https?:\/\/www\.w3\.org\/2000\/svg$/.test(u));
      if (ext.length) bad.svgExternalRef.push(`${v.vizId}: ${ext.join(',')}`);
    }
  }
  /* serves.units 绑定 */
  const units = v.serves?.units;
  if (!Array.isArray(units) || !units.length) { bad.noServesUnits.push(v.vizId); continue; }
  for (const uid of units) {
    const rec = unitIndexById.get(uid);
    if (!rec) { bad.unitNotFound.push(`${v.vizId} serves.units=${uid}`); continue; }
    const refs = rec.unit.entryRefs || [];
    for (const e of refs) if (!irEntryIds.has(e)) bad.unitEntryRefsUnresolved.push(`${v.vizId} ${uid} entryRefs=${e}`);
    /* 教材单元若另设可视化绑定声明，必须与登记一致（登记为单一事实源） */
    const localRefs = rec.unit.visualizations || rec.unit.visualizationRefs || [];
    if (Array.isArray(localRefs) && localRefs.length) {
      const conflict = localRefs.filter(x => !units.includes(x) && x !== v.vizId);
      if (conflict.length) bad.unitBindingConflict.push(`${uid} 本地声明 ${localRefs.join(',')} 与登记 ${v.vizId} 冲突`);
    }
  }
}
const unregisteredAssets = assetFiles.filter(a => !declaredAssets.has(a));

/* ---------------- 登记覆盖对象（requiredCoverage） ----------------
 * 覆盖判据：某主题被覆盖 ⟺ 存在至少一条「已过质量门」的登记条目，
 *   其 title / caption / altText / elementLabels / serves.note 中同时含该主题的全部特征词。
 * 特征词表在此显式列出（随脚本归档），便于后续轮次调整口径。
 */
const COVERAGE_TOKENS = {
  '复平面与复数的几何表示': ['复平面', '复数'],
  '复数四则运算的几何意义': ['复数', '几何'],
  '复映射的几何效果': ['复映射'],
  '围道与积分方向': ['围道', '方向'],
  '幂级数收敛圆盘': ['幂级数', '收敛'],
  'Laurent 环域': ['Laurent', '环域'],
  '留数与孤立奇点': ['留数', '孤立奇点'],
  '辐角原理': ['辐角'],
  '实积分围道': ['实积分', '围道'],
  '共形映射示例': ['共形']
};
const requiredCoverage = REGISTRY.visualization?.requiredCoverage || [];
const coverageReport = requiredCoverage.map(topic => {
  const tokens = COVERAGE_TOKENS[topic] || [topic];
  const hits = online.filter(v => {
    const txt = [v.title, v.caption, v.altText, v.serves?.note, ...(v.elementLabels || [])].filter(Boolean).join(' | ');
    return tokens.every(t => txt.includes(t));
  }).map(v => v.vizId);
  return { topic, tokens, hits, covered: hits.length > 0 };
});
const uncoveredCoverage = coverageReport.filter(c => !c.covered).map(c => `「${c.topic}」（特征词 ${c.tokens.join('+')}）无任何已过质量门的登记条目覆盖`);

/* ---------------- API 计数一致性 ---------------- */
const apiIssues = [];
let apiTotal = null;
let apiItems = [];
{
  const r = await fetch(`${BASE}/api/view/visualizations`);
  const j = await r.json();
  apiTotal = j.total;
  apiItems = j.items || [];
  if (apiTotal !== online.length) apiIssues.push(`API total=${apiTotal}，已过质量门条目数=${online.length}`);
  if (apiItems.length !== online.length) apiIssues.push(`API items=${apiItems.length}，已过质量门条目数=${online.length}`);
  const ids = new Set(apiItems.map(x => x.vizId));
  for (const v of online) if (!ids.has(v.vizId)) apiIssues.push(`API 未下发已过质量门条目 ${v.vizId}`);
  for (const v of items) if (!gatePass(v) && ids.has(v.vizId)) apiIssues.push(`API 下发了未过质量门条目 ${v.vizId}`);
  for (const x of apiItems) if (!x.svg || !x.svg.includes('<svg')) apiIssues.push(`${x.vizId} API 响应缺少内联 SVG`);
}

dumpEvidence('viz-registry.json', {
  counts: { total: items.length, online: online.length, baselineTotal: 13, baselineOnline: 13 },
  bad, unregisteredAssets, coverageReport, uncoveredCoverage, apiIssues,
  assets: assetFiles
});

/* ---------------- 断言 ---------------- */
A.ok('可视化登记条目数与基线一致（total 13）', items.length === 13, `实测 total=${items.length}`);
A.ok('可视化上线条目数与基线一致（online 13）', online.length === 13, `实测 online=${online.length}`);
A.ok('全部登记条目均通过质量门（online == total）', bad.gateFailed.length === 0, bad.gateFailed.join('; '));
A.ok('vizId 唯一且格式为 viz-NNNN', bad.dupVizId.length === 0 && bad.badVizIdFormat.length === 0,
  `重复 ${bad.dupVizId.join(',')}；格式异常 ${bad.badVizIdFormat.join(',')}`);
A.ok('登记条目 title/caption/altText/elementLabels 齐备',
  bad.noTitle.length === 0 && bad.noCaption.length === 0 && bad.noAltText.length === 0 && bad.noElementLabels.length === 0,
  [bad.noTitle, bad.noCaption, bad.noAltText, bad.noElementLabels].map(a => a.join(',')).filter(Boolean).join('; '));
A.ok('质量门四项均为布尔值', bad.gateNotBool.length === 0, bad.gateNotBool.slice(0, 5).join('; '));
A.ok('登记的图形资产文件均存在', bad.assetMissing.length === 0, bad.assetMissing.join('; '));
A.ok('资产路径不越界且为 .svg', bad.assetEscape.length === 0 && bad.assetNotSvg.length === 0,
  `越界 ${bad.assetEscape.join(',')}；非 svg ${bad.assetNotSvg.join(',')}`);
A.ok('assets 目录无未登记的图形文件', unregisteredAssets.length === 0, unregisteredAssets.join(', '));
A.ok('SVG 内不写死色值', bad.svgHexColor.length === 0, bad.svgHexColor.slice(0, 5).join('; '));
A.ok('SVG 无外部资源引用（除 SVG 命名空间）', bad.svgExternalRef.length === 0, bad.svgExternalRef.slice(0, 5).join('; '));
A.ok('登记 serves.units 全部命中教材单元索引', bad.unitNotFound.length === 0, bad.unitNotFound.join('; '));
A.ok('被服务单元的 entryRefs 全部命中 proof-ir 条目', bad.unitEntryRefsUnresolved.length === 0, bad.unitEntryRefsUnresolved.slice(0, 5).join('; '));
A.ok('教材单元索引中的可视化绑定声明与登记不冲突（登记为单一事实源）', bad.unitBindingConflict.length === 0, bad.unitBindingConflict.join('; '));
A.ok('登记的 requiredCoverage 覆盖对象逐项有对应可视化', uncoveredCoverage.length === 0, uncoveredCoverage.join('; '));
A.ok('API 下发的可视化计数与实况一致（total/items 均等于已过质量门条目数）', apiIssues.length === 0, apiIssues.slice(0, 5).join('; '));

console.log(`[viz-registry] 登记 total=${items.length} online=${online.length}（基线 13/13）；资产 ${assetFiles.length} 个`);
console.log(`[viz-registry] requiredCoverage 覆盖：${coverageReport.map(c => `${c.covered ? '✓' : '✗'}${c.topic}`).join('  ')}`);
console.log(`[viz-registry] 证据：${path.join(EVIDENCE_DIR, 'viz-registry.json')}`);
A.finish();

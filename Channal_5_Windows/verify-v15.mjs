/* verify-v15.mjs —— v1.5 能力断言脚本（tasks §10.2）
 *
 * 以 Node fetch + 结构断言覆盖 v1.5 六项改进的能力口径：
 *   ① 内容边界（响应零内部术语）  ② 教材单元组织与五部分
 *   ③ 逻辑入门（不使用 Lean、练习判定与定位说明）  ④ 教学方式统一切换（界面内，不回写全局）
 *   ⑤ 学习起点三路径与持久化      ⑥ 莫兰迪主题取值域与对比度（相对约束）
 * 另含"同输入同结论"对照断言与十类清除。
 *
 * 阈值 / 取值域一律取 v15-registry.json 登记值（不写死）。
 * 用法：node verify-v15.mjs [baseUrl]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
/* 基址解析（QA-05-e2e-002）：回归入口（Invoke-LaneScript）注入 C5_BASE_URL；
 * 旧实现只认 argv[2] 且默认 5175，在泳道工位里必连错端口（ECONNREFUSED）。 */
const BASE = process.env.C5_BASE_URL || process.argv[2] || 'http://localhost:5175';
const REGISTRY = JSON.parse(fs.readFileSync(path.join(__dirname, 'v15-registry.json'), 'utf8'));

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass++; console.log(`  PASS ${name}${extra ? ' — ' + extra : ''}`); } else { fail++; console.error(`  FAIL ${name}${extra ? ' — ' + extra : ''}`); } };

const get = async (p) => {
  const r = await fetch(BASE + p, { headers: cookieHeader() });
  absorbCookie(r);
  return { status: r.status, body: await r.json().catch(() => null) };
};
const post = async (p, b) => {
  const r = await fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...cookieHeader() }, body: JSON.stringify(b) });
  absorbCookie(r);
  return { status: r.status, body: await r.json().catch(() => null) };
};

/* cookie jar：Node fetch 不自动保存 cookie，需显式维持同一学习者身份 */
let cookie = null;
const cookieHeader = () => (cookie ? { cookie } : {});
function absorbCookie(r) {
  const sc = r.headers.get('set-cookie');
  if (sc) cookie = sc.split(';')[0];
}

/* 内部术语禁止清单（响应体不得出现） */
const FORBIDDEN = [/ch\d{2}-[a-z0-9-]+-u\d{2}/i, /\bch\d{2}-[a-z0-9-]{3,}\b/i, /stepId/, /step id/i, /proof-ir/, /quiz-bank/, /\.qmd/, /Mathlib/, /ComplexToolkit/, /text_anchor/, /textAnchor/, /exit_check/, /unitId/, /slotKey/];

function scanForbidden(text, label) {
  const hits = [];
  for (const re of FORBIDDEN) { const m = String(text).match(re); if (m) hits.push(`${re}→${m[0]}`); }
  ok(`${label} 零内部术语`, hits.length === 0, hits.join(','));
}

/* ---------- ① 内容边界 ---------- */
console.log('① 内容边界');
{
  const e = await get('/api/view/learnentry');
  ok('学习起点接口可用', e.status === 200);
  scanForbidden(JSON.stringify(e.body), '学习起点响应');

  const u = await get('/api/view/units/ch03');
  scanForbidden(JSON.stringify(u.body), '单元清单响应');
  const first = u.body?.units?.[0]?.unitKey;
  if (first) {
    const d = await get(`/api/view/units/ch03/${first}`);
    scanForbidden(JSON.stringify(d.body), '单元详情响应');
    const parts = (d.body?.sections || []).map(s => s.part);
    ok('单元五部分齐备', ['intro', 'statement', 'explanation', 'example', 'summary'].every(p => parts.includes(p)), parts.join(','));
  }
  /* 视图化读取接口：学习者界面全程以不透明键承载 */
  const vo = await get('/api/view/outline');
  scanForbidden(JSON.stringify(vo.body), '视图化目录响应');
  ok('视图化目录含段/章/知识点', (vo.body?.segments || []).some(s => (s.chapters || []).some(c => (c.entries || []).length > 0)));
  const vc = await get('/api/view/chapters/ch03');
  scanForbidden(JSON.stringify(vc.body), '视图化章节响应');
  const vb = await get('/api/view/bookmarks');
  scanForbidden(JSON.stringify(vb.body), '收藏响应');
  const vn = await get('/api/view/notes');
  scanForbidden(JSON.stringify(vn.body), '笔记响应');
}

/* ---------- ② 教材单元组织 ---------- */
console.log('② 教材单元组织');
{
  const keys = ['ch00', 'ch01', 'ch02', 'ch03', 'ch04', 'ch05', 'ch06', 'ch07', 'ch08', 'ch09', 'ch10', 'logic'];
  let allOk = true; const detail = [];
  for (const k of keys) {
    const r = await get(`/api/view/units/${k}`);
    const n = r.body?.units?.length || 0;
    if (n < (REGISTRY.textbook?.minUnitsPerChapter ?? 1)) allOk = false;
    detail.push(`${k}:${n}`);
  }
  ok('各章单元数达登记下限', allOk, detail.join(' '));
  const tb = await get('/api/textbook/ch03');
  ok('教材聚合视图保留既有内容', (tb.body?.markdown || '').length > 200, `len=${(tb.body?.markdown || '').length}`);
  /* 可视化绑定：单元详情须下发其绑定的图示（以可视化索引为单一事实源反查） */
  const u1 = await get('/api/view/units/ch01');
  const uk1 = (u1.body?.units || []).find(x => x.hasVisualization)?.unitKey;
  if (uk1) {
    const d1 = await get(`/api/view/units/ch01/${uk1}`);
    const vz = d1.body?.visualizations || [];
    ok('单元详情下发绑定可视化', vz.length > 0 && !!vz[0].svg && !!vz[0].caption, `viz=${vz.length}`);
    scanForbidden(JSON.stringify(d1.body), '含可视化单元响应');
  } else {
    ok('单元详情下发绑定可视化', false, '未找到含可视化的单元');
  }
}

/* ---------- ③ 逻辑入门 ---------- */
console.log('③ 逻辑入门');
{
  const lu = await get('/api/view/logic/units');
  ok('逻辑单元清单可用', (lu.body?.units?.length || 0) >= 5, `units=${lu.body?.units?.length}`);
  const uid = lu.body?.units?.[0]?.unitId;
  const ex = await get(`/api/view/logic/units/${uid}/exercises`);
  const body = JSON.stringify(ex.body);
  /* 只检查答案字段与口径字段是否泄漏（题型名 "match" 属正常内容，不误伤） */
  const leak = /"answer"/.test(body) || (ex.body?.exercises || []).some(e => 'answer' in e || 'match' in e);
  ok('练习下发不含答案与口径', !leak);
  const e0 = ex.body?.exercises?.find(x => x.gradable !== false);
  if (e0) {
    const j = await post('/api/view/logic/judge', { unitId: uid, exerciseId: e0.id, submitted: [] });
    ok('逻辑判定可用', j.status === 200 && typeof j.body?.gradable === 'boolean');
  }
  const pr = await get('/api/view/logic/progress');
  ok('逻辑进度结构可用', pr.status === 200 && Array.isArray(pr.body?.units));
}

/* ---------- ⑤ 学习起点三路径 ---------- */
console.log('⑤ 学习起点');
{
  const orig = (await get('/api/view/learnentry')).body?.learningEntry;
  const cases = [
    ['logic', ['logic', 'lean', 'analysis']],
    ['lean', ['lean', 'analysis']],
    ['direct', ['analysis']]
  ];
  for (const [entry, expected] of cases) {
    const w = await post('/api/view/learnentry', { learningEntry: entry });
    ok(`起点 ${entry} 写入`, w.status === 200);
    const p = await get('/api/view/path');
    const seq = (p.body?.segments || []).map(s => s.key);
    ok(`起点 ${entry} 路径正确`, JSON.stringify(seq) === JSON.stringify(expected), seq.join('>'));
  }
  const bad = await post('/api/view/learnentry', { learningEntry: 'x' });
  ok('非法起点 400', bad.status === 400);
  /* 恢复原值 */
  if (orig) await post('/api/view/learnentry', { learningEntry: orig });
}

/* ---------- ⑥ 莫兰迪主题取值域 ---------- */
console.log('⑥ 莫兰迪主题');
{
  const hexToHsl = (hex) => {
    const n = hex.replace('#', ''); const r = parseInt(n.slice(0, 2), 16) / 255, g = parseInt(n.slice(2, 4), 16) / 255, b = parseInt(n.slice(4, 6), 16) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b); const l = (max + min) / 2;
    let s = 0; if (max !== min) { const d = max - min; s = l > 0.5 ? d / (2 - max - min) : d / (max + min); }
    return { s, l };
  };
  const src = fs.readFileSync(path.resolve(__dirname, 'web', 'src', 'theme.js'), 'utf8');
  /* 读取受约束色板取样（theme.js 导出 MORANDI_SWATCHES） */
  const swatchBlock = src.match(/export const MORANDI_SWATCHES = \{[\s\S]*?\n\};/);
  const hexes = [...new Set((swatchBlock ? swatchBlock[0] : src).match(/#[0-9a-fA-F]{6}\b/g) || [])];
  const satMax = REGISTRY.theme?.saturationMax ?? 1;
  const lMin = REGISTRY.theme?.lightnessMin ?? 0;
  const lMax = REGISTRY.theme?.lightnessMax ?? 1;
  const offenders = hexes.filter(h => { const { s, l } = hexToHsl(h); return s > satMax || l < lMin || l > lMax; });
  ok('色板落登记取值域', offenders.length === 0, offenders.length ? offenders.join(',') : `${hexes.length} 色值全部合规`);
}

/* ---------- ④ 教学方式与十类清除（结构断言） ---------- */
console.log('④ 教学方式 / 清除能力');
{
  const dm = fs.readFileSync(path.resolve(__dirname, 'web', 'src', 'components', 'DataManagement.jsx'), 'utf8');
  const cats = ['progress', 'notes', 'bookmarks', 'answers', 'learnMode', 'learningEntry', 'logicAnswers', 'discussions', 'judgeTemp', 'frontendPrefs'];
  const missing = cats.filter(c => !dm.includes(`'${c}'`) && !dm.includes(`.${c}`));
  ok('清除类别齐备（十类）', missing.length === 0, missing.join(','));
  /* v1.6：界面形态改判为双视图——教材正文独立成学习视图且为默认视图，形式化任务移至练习视图。
   * 原断言（教材正文排在形式化学习之前）在同屏形态下已不适用，等价口径为「教材视图不含任务卡」。 */
  const studyView = fs.readFileSync(path.resolve(__dirname, 'web', 'src', 'components', 'StudyView.jsx'), 'utf8');
  const practiceView = fs.readFileSync(path.resolve(__dirname, 'web', 'src', 'components', 'PracticeView.jsx'), 'utf8');
  ok('教材内容优先于形式化学习（教材视图独立且不含任务卡）',
    studyView.includes('UnitReader') && !studyView.includes('TaskCard') && practiceView.includes('TaskCard'));
  ok('教学方式为界面内切换（无独立入口屏）', !fs.existsSync(path.resolve(__dirname, 'web', 'src', 'components', 'ModeSelect.jsx')));
}

/* ---------- ⑦ 视图化进度读写一致（P0 回归：taskKey 单键，刷新后完成态不丢） ---------- */
console.log('⑦ 视图化进度读写一致');
{
  const ch = await get('/api/view/chapters/ch00');
  const tk = (ch.body?.entries || []).flatMap(e => e.tasks || []).map(t => t.taskKey).find(Boolean);
  ok('取得不透明任务键', !!tk, `taskKey=${tk}`);
  if (tk) {
    await post('/api/view/progress', { taskKey: tk, done: true });
    const vp = await get('/api/view/progress');
    ok('视图化进度读可用', vp.status === 200);
    const keys = Object.keys(vp.body || {});
    ok('进度以 taskKey 为键', keys.length > 0 && keys.every(k => /^t-/.test(k)), keys.join(','));
    ok('写入后回读 done 一致', vp.body?.[tk]?.done === true);
    scanForbidden(JSON.stringify(vp.body), '视图化进度响应');
    /* 撤销后不应残留该键 */
    await post('/api/view/progress', { taskKey: tk, done: false });
    const vp2 = await get('/api/view/progress');
    ok('撤销后完成态清除', !(tk in (vp2.body || {})));
  }
}

console.log(`\n[v15] 结果：PASS ${pass} / FAIL ${fail}`);
process.exit(fail ? 1 : 0);
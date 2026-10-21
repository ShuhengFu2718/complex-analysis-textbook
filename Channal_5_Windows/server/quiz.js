/* 题库加载器（quiz-bank SSOT，与 proof-ir 按 step id 对齐，5s 热重载）
   防泄露分层：answer/match/candidates/reference/blanks/l2check 仅服务端内存持有，永不下发 */
import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

const HOLE_RE = /⟦HOLE:([^⟧]+)⟧/g;
const isStr = v => typeof v === 'string' && v.trim() !== '';

let quizMap = new Map();   // stepId -> 合法题库条目
let quizLoadedAt = null;
let quizSig = null;
let deps = null;           // { dir, allStepIds }

function validateEntry(raw, allIds, file) {
  const warn = msg => console.warn(`[quiz] ${file}: ${msg}`);
  if (!raw || typeof raw !== 'object') { warn('条目非对象，丢弃'); return null; }
  if (!isStr(raw.stepId)) { warn('stepId 缺失，丢弃'); return null; }
  if (!allIds().has(raw.stepId)) { warn(`stepId ${raw.stepId} 不在 proof-ir，丢弃（题库与课程库未对齐）`); return null; }
  if (!isStr(raw.skeleton)) { warn(`${raw.stepId} 缺骨架，按无题库处理`); return null; }
  const holes = Array.isArray(raw.holes) ? raw.holes : [];
  if (!holes.length) { warn(`${raw.stepId} 缺挖空位声明，按无题库处理`); return null; }
  const seen = new Set();
  for (const h of holes) {
    if (!h || !isStr(h.key)) { warn(`${raw.stepId} 存在挖空位缺 key，按无题库处理`); return null; }
    if (seen.has(h.key)) { warn(`${raw.stepId} 挖空位 key 重复：${h.key}，按无题库处理`); return null; }
    seen.add(h.key);
    if (h.match === 'candidates') {
      if (!Array.isArray(h.candidates) || !h.candidates.some(isStr)) { warn(`${raw.stepId} 挖空位 ${h.key} candidates 非法，按无题库处理`); return null; }
    } else {
      if (!isStr(h.answer)) { warn(`${raw.stepId} 挖空位 ${h.key} 缺参考答案，按无题库处理`); return null; }
    }
  }
  const keysInSkel = [...String(raw.skeleton).matchAll(HOLE_RE)].map(m => m[1]);
  if (keysInSkel.length !== holes.length || keysInSkel.some(k => !seen.has(k))) {
    warn(`${raw.stepId} 骨架占位与挖空位声明不一致，按无题库处理`); return null;
  }
  /* v1.3 扩展段：reference / blanks / l2check（非法仅告警回退该段，不影响骨架关卡能力） */
  let reference = null;
  if (raw.reference && typeof raw.reference === 'object') {
    if (isStr(raw.reference.code) && Array.isArray(raw.reference.walkthrough) && raw.reference.walkthrough.every(w => typeof w === 'string' && w.trim() !== '')) {
      reference = { code: String(raw.reference.code), walkthrough: raw.reference.walkthrough };
    } else warn(`${raw.stepId} reference 结构非法，按无参考解析处理`);
  }
  const blanks = [];
  for (const b of (Array.isArray(raw.blanks) ? raw.blanks : [])) {
    if (b && (b.layer === 'L1' || b.layer === 'L2') && isStr(b.slotKey) && isStr(b.prompt) && isStr(b.answer)) {
      blanks.push({ layer: b.layer, slotKey: b.slotKey, prompt: b.prompt, answer: b.answer });
    } else warn(`${raw.stepId} 存在非法 blanks 槽位，已跳过`);
  }
  let l2check = null;
  const lc = raw.l2check;
  if (lc && typeof lc === 'object') {
    if (lc.type === 'keywords' && Array.isArray(lc.mustInclude) && lc.mustInclude.some(isStr)) {
      l2check = { type: 'keywords', mustInclude: lc.mustInclude.filter(isStr), mustExclude: (Array.isArray(lc.mustExclude) ? lc.mustExclude : []).filter(isStr) };
    } else if (lc.type === 'template' && Array.isArray(lc.segments) && lc.segments.filter(isStr).length > 1) {
      l2check = { type: 'template', segments: lc.segments.filter(isStr) };
    } else if (lc.type === 'candidates' && Array.isArray(lc.candidates) && lc.candidates.some(isStr)) {
      l2check = { type: 'candidates', candidates: lc.candidates.filter(isStr) };
    } else warn(`${raw.stepId} l2check 口径非法，按无口径处理`);
  }
  return {
    stepId: raw.stepId,
    title: isStr(raw.title) ? raw.title : null,
    skeleton: String(raw.skeleton),
    holes: holes.map(h => ({
      key: h.key, prompt: isStr(h.prompt) ? h.prompt : null,
      answer: h.match === 'candidates' ? '' : String(h.answer).trim(),
      match: h.match === 'candidates' ? 'candidates' : 'exact',
      candidates: h.match === 'candidates' ? h.candidates.filter(isStr).map(s => s.trim()) : []
    })),
    reference, blanks, l2check
  };
}

function loadQuiz() {
  const map = new Map();
  const files = fs.existsSync(deps.dir) ? fs.readdirSync(deps.dir).filter(f => f.endsWith('.yaml')).sort() : [];
  for (const f of files) {
    let doc;
    try { doc = yaml.load(fs.readFileSync(path.join(deps.dir, f), 'utf8')); }
    catch (e) { console.warn(`[quiz] ${f} 解析失败：${e.message}，整文件跳过`); continue; }
    for (const raw of (doc && Array.isArray(doc.steps) ? doc.steps : [])) {
      const entry = validateEntry(raw, deps.allStepIds, f);
      if (entry) {
        if (map.has(entry.stepId)) console.warn(`[quiz] stepId ${entry.stepId} 重复登记（${f}），保留后者`);
        map.set(entry.stepId, entry);
      }
    }
  }
  quizMap = map;
  quizLoadedAt = new Date().toISOString();
  console.log(`[quiz] ${files.length} quiz files, ${map.size} entries (loaded ${quizLoadedAt})`);
}

function signature() {
  if (!fs.existsSync(deps.dir)) return 'missing';
  const files = fs.readdirSync(deps.dir).filter(f => f.endsWith('.yaml'));
  return files.map(f => fs.statSync(path.join(deps.dir, f)).mtimeMs).join('|') + `#${files.length}`;
}

export function initQuiz({ dir, allStepIds }) {
  deps = { dir, allStepIds };
  loadQuiz();
  quizSig = signature();
  setInterval(() => {
    try {
      const s = signature();
      if (s !== quizSig) { quizSig = s; loadQuiz(); console.log('[quiz] quiz-bank changed -> reloaded'); }
    } catch { /* ignore */ }
  }, 5000);
}

export const getQuiz = stepId => quizMap.get(stepId) || null;
export const quizInfo = () => ({ loadedAt: quizLoadedAt, size: quizMap.size });

/* 题库条目的合法性依赖 proof-ir 的步骤全集；proof-ir 变更后必须强制重载，
 * 否则新建章节的题库会因「stepId 不在 proof-ir」被整批丢弃。 */
export function reloadQuiz() {
  loadQuiz();
  quizSig = signature();
}
/* logic.js —— 形式逻辑入门：内容与题库加载器（tasks §7.1）
 *
 * 逻辑入门不使用 Lean：内容为「阅读 + 练习」；题库按逻辑单元（unitId）对齐，独立目录，
 * 不与形式化题库对齐校验耦合。答案与判定口径永不下发，仅服务端内存持有。
 * 独立 5s 签名热重载。
 */
import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { TEXTBOOK_DIR, LOGIC_BANK_DIR } from './config.js';

/* 内容根由 config.js 解析（支持发行版布局与仓库布局） */
const UNITS_DIR = path.join(TEXTBOOK_DIR, '_units', 'logic');
const BANK_DIR = LOGIC_BANK_DIR;

let units = [];      // [{ unitId, order, title, objectives, exercises: [...] }]
let bankErrors = [];

function readUnitIndex() {
  const f = path.join(UNITS_DIR, 'index.yaml');
  if (!fs.existsSync(f)) return null;
  try { return yaml.load(fs.readFileSync(f, 'utf8')); } catch (e) { bankErrors.push(`index.yaml 解析失败：${e.message}`); return null; }
}

function loadBank(unitId) {
  const f = path.join(BANK_DIR, `${unitId}.yaml`);
  if (!fs.existsSync(f)) return [];
  try {
    const y = yaml.load(fs.readFileSync(f, 'utf8'));
    return Array.isArray(y?.exercises) ? y.exercises : [];
  } catch (e) { bankErrors.push(`${unitId}.yaml 解析失败：${e.message}`); return []; }
}

function load() {
  bankErrors = [];
  const idx = readUnitIndex();
  if (!idx || !Array.isArray(idx.units)) { units = []; return; }
  units = idx.units
    .slice()
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map(u => ({
      unitId: u.unitId,
      order: u.order ?? 0,
      title: u.title || '',
      objectives: u.objectives || [],
      exercises: loadBank(u.unitId)
    }));
}

function signature() {
  const parts = [];
  for (const dir of [UNITS_DIR, BANK_DIR]) {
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
  try {
    const s = signature();
    if (s !== sig) { sig = s; load(); console.log('[logic] 逻辑入门内容变更 -> 已重载'); }
  } catch { /* ignore */ }
}, 5000);

/* ---------------- 对外的服务端接口 ---------------- */

export const listUnits = () => units;
export const getUnit = unitId => units.find(u => u.unitId === unitId) || null;
/* 练习标识一律用复合键 `unitId::exerciseId`（QA-01-content-016）：原实现 allExerciseIds 用裸 id、
   gradableExerciseIds 用复合键 —— 两套键空间不一致，任何按其中一个去查另一个的地方都会静默查不到。
   allExerciseIds 目前无调用方（保留导出供外部使用），统一为复合键即可。 */
export const allExerciseIds = () => new Set(units.flatMap(u => u.exercises.map(e => `${u.unitId}::${e.id}`)));
export const gradableExerciseIds = () => new Set(units.flatMap(u => u.exercises.filter(e => e.gradable !== false).map(e => `${u.unitId}::${e.id}`)));
export const getExercise = (unitId, exerciseId) => getUnit(unitId)?.exercises.find(e => e.id === exerciseId) || null;
export const bankErrorList = () => bankErrors.slice();

/** 供学习路径消费的逻辑段上下文。 */
export function logicPathContext(logicAnswers) {
  return {
    unitIds: units.map(u => u.unitId),
    gradableIds: gradableExerciseIds(),
    answers: logicAnswers || {}
  };
}
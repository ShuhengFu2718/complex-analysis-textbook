/* 学习者分桶存储（原子写 tmp+rename；八字段默认结构，存量文件缺字段读取即补默认值——零迁移） */
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './config.js';

/* 数据根由 config.js 统一解析（C5_DATA_DIR 可覆盖，默认 server/data），此处转出以保持既有导入路径 */
export { DATA_DIR };
const LEARNERS_DIR = path.join(DATA_DIR, 'learners');

const DEFAULT_BUCKET = () => ({
  progress: {}, notes: [], bookmarks: [], answers: {}, learnMode: null,
  /* v1.5 新增两键：学习起点（三值枚举）与逻辑练习作答（键 unitId::exerciseId） */
  learningEntry: null, logicAnswers: {},
  /* 多关卡串联：确认类关卡状态（键 scopeKey::gate，值 {at}） */
  gates: {}
});
const learnerFile = id => path.join(LEARNERS_DIR, `${id}.json`);

export function readLearner(id) {
  try {
    const d = JSON.parse(fs.readFileSync(learnerFile(id), 'utf8'));
    return {
      progress: d.progress && typeof d.progress === 'object' && !Array.isArray(d.progress) ? d.progress : {},
      notes: Array.isArray(d.notes) ? d.notes : [],
      bookmarks: Array.isArray(d.bookmarks) ? d.bookmarks : [],
      answers: d.answers && typeof d.answers === 'object' && !Array.isArray(d.answers) ? d.answers : {},
      learnMode: ['L1', 'L2', 'L3', 'L4'].includes(d.learnMode) ? d.learnMode : null,
      /* v1.5：学习起点三值枚举（非法值回退 null）；逻辑练习作答为对象（键 unitId::exerciseId） */
      learningEntry: ['logic', 'lean', 'direct'].includes(d.learningEntry) ? d.learningEntry : null,
      logicAnswers: d.logicAnswers && typeof d.logicAnswers === 'object' && !Array.isArray(d.logicAnswers) ? d.logicAnswers : {},
      gates: d.gates && typeof d.gates === 'object' && !Array.isArray(d.gates) ? d.gates : {}
    };
  } catch { return DEFAULT_BUCKET(); }
}

export function writeLearner(id, data) {
  atomicWriteJson(learnerFile(id), data);
}

/* 全局共享讨论区（全班共用），author 带 learner 短标识 */
const DISCUSSIONS = path.join(DATA_DIR, 'discussions.json');
export function readDiscussions() {
  try { return JSON.parse(fs.readFileSync(DISCUSSIONS, 'utf8')); }
  catch { return []; }
}
export function writeDiscussions(list) {
  atomicWriteJson(DISCUSSIONS, list);
}

/* 通用原子写（供 purge 等复用）：写 .tmp 后 rename 替换 */
export function atomicWriteJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}
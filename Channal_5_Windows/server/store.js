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
  const file = learnerFile(id);
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (e) {
    /* 文件不存在 ⇒ 新学习者：空分桶是正确语义，不算异常 */
    if (e && (e.code === 'ENOENT')) return DEFAULT_BUCKET();
    /* 其它读失败（权限、占用、路径异常）**不得**静默当空分桶 ——
       否则下一次写入会把原数据整体覆盖，学习者的学习记录无痕消失。
       同样处理：改名保留 + 返回空分桶（服务仍可用，但原文件不销毁）。 */
    preserveCorrupt(file, e);
    return DEFAULT_BUCKET();
  }
  try {
    const d = JSON.parse(raw);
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
  } catch (e) {
    /* JSON 解析失败 = 文件损坏：**保留原文件**（改名 *.corrupt-<ts>，沿用 identity.js 的既有约定），
       绝不能让它被下一次写入静默覆盖 —— 学习数据不可恢复是最不可接受的一类事故。 */
    preserveCorrupt(file, e);
    return DEFAULT_BUCKET();
  }
}

/* 损坏/不可读文件的保留策略：改名加 .corrupt-<时间戳> 后缀（不删除），供人工恢复。
   与 identity.js:28 的 local-learner.json 口径一致（release/registry.json 已登记该通配）。 */
function preserveCorrupt(file, cause) {
  try {
    if (!fs.existsSync(file)) return;
    fs.renameSync(file, `${file}.corrupt-${Date.now()}`);
    console.error(`[store] 学习数据文件损坏，已保留为 *.corrupt-<ts>：${path.basename(file)}（${cause && cause.message}）`);
  } catch { /* 保留失败也不能让读路径抛错：服务仍应可用 */ }
}

export function writeLearner(id, data) {
  atomicWriteJson(learnerFile(id), data);
}

/* ---------------- 读-改-写互斥（v1.6.1 BE-1，根治丢失更新） ----------------
 *
 * 缺陷（QA-04/05 api 泳道，A7）：同一学习者的并发写各自走「readLearner → 改 → writeLearner」，
 * 后写者基于**旧快照**整包覆盖 ⇒ 先到的更新被无痕抹掉（丢失更新）。
 * 原子写（tmp+rename）只保证「文件不是半写」，**不保证**「改写基于最新内容」——两者正交。
 *
 * 修法：按学习者 id 的 Promise 链互斥。锁内 readLearner → mutator → writeLearner，
 * 同一 id 的并发读-改-写严格串行（跨 id 互不阻塞）。mutator 契约：
 *   · 原地修改传入的 data 并返回 undefined（或返回替换对象）⇒ 持久化；
 *   · 返回 SKIP_WRITE ⇒ 本次不落盘（如「未找到」分支），锁照常走完。
 * 锁表防泄漏：finally 时若自己仍是队尾则删 key，避免 Map 随 learner id 无限增长。
 */
export const SKIP_WRITE = Symbol('store.skip-write');

const learnerLocks = new Map();

export function updateLearner(id, mutator) {
  const prev = learnerLocks.get(id) || Promise.resolve();
  /* prev 已含 catch：前任失败（写盘异常等）不得阻断后任的更新 */
  const run = prev.then(() => {
    const data = readLearner(id);
    const out = mutator(data);
    if (out === SKIP_WRITE) return null;
    const next = out === undefined ? data : out;
    writeLearner(id, next);
    return next;
  });
  const tail = run.then(() => { }, () => { }).then(() => {
    if (learnerLocks.get(id) === tail) learnerLocks.delete(id);
  });
  learnerLocks.set(id, tail);
  /* run 的拒绝结果原样抛给调用方（与旧同步实现的异常路径一致 → 统一 500 错误体） */
  return run;
}

/* 全局共享讨论区（全班共用），author 带 learner 短标识 */
const DISCUSSIONS = path.join(DATA_DIR, 'discussions.json');
export function readDiscussions() {
  let raw;
  try {
    raw = fs.readFileSync(DISCUSSIONS, 'utf8');
  } catch (e) {
    if (e && e.code === 'ENOENT') return [];
    /* 读失败不得静默当空列表 —— 否则下一次发帖会把原讨论区整体覆盖 */
    preserveCorrupt(DISCUSSIONS, e);
    return [];
  }
  try {
    const d = JSON.parse(raw);
    return Array.isArray(d) ? d : [];
  } catch (e) {
    /* 损坏：保留原文件，不静默覆盖 */
    preserveCorrupt(DISCUSSIONS, e);
    return [];
  }
}
export function writeDiscussions(list) {
  atomicWriteJson(DISCUSSIONS, list);
}

/* 讨论区是**全局单文件**的读-改-写，与学习者分桶同类的丢失更新面
   （并发发帖：后写者基于旧快照覆盖 ⇒ 先到的帖被抹掉，qa-api-concurrent-writes 有断言）。
   单文件 ⇒ 单条全局 Promise 链即可互斥。契约：mutator(list) **原地修改**列表，
   返回值不作为持久化内容（防「误把单帖当整表返回」造成整包覆盖）。 */
const discussionsLock = { tail: Promise.resolve() };

export function updateDiscussions(mutator) {
  const run = discussionsLock.tail.then(() => {
    const list = readDiscussions();
    mutator(list);
    writeDiscussions(list);
    return list;
  });
  discussionsLock.tail = run.then(() => { }, () => { });
  return run;
}

/* 通用原子写（供 purge 等复用）：写 .tmp 后 rename 替换
 *
 * ⚠ 两个 Windows 特有的坑（round-04 api 泳道实测 ⇒ 线上 500）：
 *   ① **临时名必须唯一**：原来固定用 `file + '.tmp'`。两个并发写同一学习者时，
 *      第二个 writer 会把第一个 writer 的临时文件**覆盖掉**，随后 rename 找不到源文件。
 *   ② **rename 需要退避重试**：Windows 上目标文件被**其它句柄短暂打开**时，
 *      `renameSync` 会失败并抛 `EPERM`（operation not permitted）。
 *      而「其它句柄」在本项目里是常态 —— 同一学习者的并发 GET 正在读该文件，
 *      测试脚本也在轮询读它（`qa-api-concurrent-writes.mjs` 明确断言「并发写中不存在 5xx」）。
 *      实测服务端日志：`EPERM: operation not permitted, rename '…json.tmp' -> '…json'`
 *      ⇒ 未捕获 ⇒ **500**。POSIX 上同样的竞争不会失败，故这是**纯 Windows 缺陷**。
 *      修法：EPERM/EBUSY/EACCES/ENOTEMPTY 时退避重试（总计约 1.2 s 窗口）。
 */
let tmpSeq = 0;

/** 同步退避（不阻塞事件循环之外的任何东西；Atomics.wait 在 Node 主线程可用）。 */
function sleepSync(ms) {
  try {
    const sab = new SharedArrayBuffer(4);
    Atomics.wait(new Int32Array(sab), 0, 0, ms);
  } catch { /* 极老环境无 SharedArrayBuffer：退化为空转 */ }
}

function renameWithRetry(tmp, file, attempts = 40) {
  for (let i = 0; i < attempts; i++) {
    try { fs.renameSync(tmp, file); return; }
    catch (e) {
      const code = e && e.code;
      const retryable = code === 'EPERM' || code === 'EBUSY' || code === 'EACCES' || code === 'ENOTEMPTY';
      if (!retryable || i === attempts - 1) throw e;
      sleepSync(5 + Math.min(i, 20) * 5);   /* 5 → 100 ms 递增，总窗口约 1.2 s */
    }
  }
}

export function atomicWriteJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  /* 唯一临时名：并发写互不干扰（也让残留清理能按名识别） */
  const tmp = `${file}.${process.pid}.${tmpSeq++}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    renameWithRetry(tmp, file);
  } finally {
    /* 失败时清掉自己的临时文件（成功时 rename 已把它移走） */
    try { if (fs.existsSync(tmp)) fs.rmSync(tmp, { force: true }); } catch { }
  }
}
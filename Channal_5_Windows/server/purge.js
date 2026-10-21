/* purge.js —— 本地数据清除执行器（十类封闭枚举；逐类独立容错；原子写保证无半清除态）
   数据单元白名单：课程内容 / 题库目录 / 身份文件（物理不可达，身份保留） */
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, readLearner, writeLearner, writeDiscussions } from './store.js';

const JUDGE_DIR = path.join(DATA_DIR, 'judge');

/* 分桶八类合并为一次原子写（减少半程窗口） */
const BUCKET_CATEGORIES = ['progress', 'notes', 'bookmarks', 'answers', 'learnMode', 'learningEntry', 'logicAnswers', 'gates'];
const RESET = {
  progress: () => ({}),
  notes: () => [],
  bookmarks: () => [],
  answers: () => ({}),
  learnMode: () => null,
  learningEntry: () => null,
  logicAnswers: () => ({}),
  gates: () => ({})
};

export const PURGE_CATEGORIES = [...BUCKET_CATEGORIES, 'discussions', 'judgeTemp'];

export function purge(categories, learnerId) {
  const results = [];
  const cats = categories.filter(c => PURGE_CATEGORIES.includes(c));

  const bucketCats = cats.filter(c => BUCKET_CATEGORIES.includes(c));
  if (bucketCats.length) {
    try {
      const data = readLearner(learnerId);
      for (const c of bucketCats) data[c] = RESET[c]();
      writeLearner(learnerId, data);
      bucketCats.forEach(c => results.push({ category: c, ok: true }));
    } catch (e) {
      bucketCats.forEach(c => results.push({ category: c, ok: false, error: String(e.message || e) }));
    }
  }
  if (cats.includes('discussions')) {
    try { writeDiscussions([]); results.push({ category: 'discussions', ok: true }); }
    catch (e) { results.push({ category: 'discussions', ok: false, error: String(e.message || e) }); }
  }
  if (cats.includes('judgeTemp')) {
    try {
      if (fs.existsSync(JUDGE_DIR)) {
        for (const f of fs.readdirSync(JUDGE_DIR)) {
          try { fs.rmSync(path.join(JUDGE_DIR, f), { force: true, recursive: true }); } catch { /* 单文件失败忽略 */ }
        }
      }
      results.push({ category: 'judgeTemp', ok: true });
    } catch (e) { results.push({ category: 'judgeTemp', ok: false, error: String(e.message || e) }); }
  }
  return results;
}
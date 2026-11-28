/* _probe-served.mjs —— 临时探针（round-03 设计用，非测试用例；交付前删除） */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');   // lanes/e2e → … → 仓库根
const BASE = 'http://localhost:6106';
const CONTENT = path.join(REPO, 'Channal_3_Content');
const yamlMod = await import(pathToFileURL(path.join(REPO, 'Channal_5_Windows', 'server', 'node_modules', 'js-yaml', 'dist', 'js-yaml.mjs')).href);
const yaml = yamlMod.default;

const rawQuiz = new Map();
const qbDir = path.join(CONTENT, '03_步骤元数据', 'quiz-bank');
for (const f of fs.readdirSync(qbDir).filter(x => x.endsWith('.yaml'))) {
  const y = yaml.load(fs.readFileSync(path.join(qbDir, f), 'utf8'));
  for (const s of (y?.steps || [])) rawQuiz.set(s.stepId, s);
}
const k8 = s => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 8);
const tk2sid = new Map([...rawQuiz.keys()].map(id => ['t-' + k8(id), id]));

const outline = await (await fetch(BASE + '/api/view/outline')).json();
const chs = (outline?.segments || []).flatMap(s => s.chapters || []);
const libLevels = [];
for (const c of chs) {
  const plan = await (await fetch(`${BASE}/api/view/chapters/${c.chapterKey}/plan`)).json();
  for (const t of (plan?.proofTasks || [])) {
    if (!t.hasQuiz) continue;
    const sid = tk2sid.get(t.taskKey);
    const raw = rawQuiz.get(sid);
    if (!raw) continue;
    for (const h of (raw.holes || [])) {
      if (/ComplexToolkit\.|Mathlib\./.test(String(h.answer || ''))) {
        libLevels.push({ chapterKey: c.chapterKey, taskKey: t.taskKey, stepId: sid, key: h.key, answer: String(h.answer) });
      }
    }
  }
}

/* 教材正文：按章 */
const qmdDir = path.join(CONTENT, '01_教材正文');
const qmdByCh = new Map();
for (const f of fs.readdirSync(qmdDir).filter(x => x.endsWith('.qmd'))) {
  const m = /^Ch(\d{2})_/.exec(f);
  const ch = m ? 'ch' + m[1] : f;
  qmdByCh.set(ch, (qmdByCh.get(ch) || '') + '\n' + fs.readFileSync(path.join(qmdDir, f), 'utf8'));
}
/* 教材单元正文（服务端聚合下发） */
const unitTextByCh = new Map();
for (const c of chs) {
  const u = await (await fetch(`${BASE}/api/view/units/${c.chapterKey}`)).json();
  let txt = '';
  for (const un of (u?.units || [])) {
    const d = await (await fetch(`${BASE}/api/view/units/${c.chapterKey}/${un.unitKey}`)).json();
    for (const s of (d?.sections || [])) txt += '\n' + String(s.markdown || '');
  }
  unitTextByCh.set(c.chapterKey, txt);
}

const rows = [];
for (const L of libLevels) {
  const served = await (await fetch(`${BASE}/api/view/quiz/${L.taskKey}`)).json();
  const rev = await (await fetch(`${BASE}/api/view/quiz/${L.taskKey}/reveal`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).json();
  const pre = [served.title, served.taskText, ...(served.holes || []).map(h => h.prompt), ...(served.blanks || []).map(b => b.prompt)].filter(Boolean).join('\n');
  const reveal = [rev?.reference?.code, ...(rev?.reference?.walkthrough || [])].filter(Boolean).join('\n');
  const sym = (String(L.answer).match(/ComplexToolkit\.[A-Za-z0-9_]+|Mathlib\.[A-Za-z0-9_]+/) || [])[0] || null;
  const bt = /`([^`]+)`/.exec(String(served.taskText || ''));
  rows.push({
    stepId: L.stepId, chapterKey: L.chapterKey, taskKey: L.taskKey,
    answer: L.answer, sym,
    hasInstr: !!bt,
    instrEqualsAnswer: bt ? bt[1].trim() === L.answer : null,
    answerVerbatimInPre: pre.includes(L.answer),
    symInPre: sym ? pre.includes(sym) : null,
    answerVerbatimInReveal: reveal.includes(L.answer),
    symInReveal: sym ? reveal.includes(sym) : null,
    symInQmd: sym ? String(qmdByCh.get(L.chapterKey) || '').includes(sym) : null,
    symInUnits: sym ? String(unitTextByCh.get(L.chapterKey) || '').includes(sym) : null,
    preSample: String(served.taskText || '').slice(0, 90)
  });
}
const n = k => rows.filter(r => r[k] === true).length;
console.log('总数', rows.length);
console.log('有反引号指令:', n('hasInstr'));
console.log('下发题面(taskText+prompts)含答案全文:', n('answerVerbatimInPre'));
console.log('下发题面含库名标识:', n('symInPre'));
console.log('reveal(reference.code+walkthrough)含答案全文:', n('answerVerbatimInReveal'));
console.log('reveal 含库名标识:', n('symInReveal'));
console.log('同章教材 qmd 含库名标识:', n('symInQmd'));
console.log('同章教材单元正文(含服务端下发) 含库名标识:', n('symInUnits'));
console.log('--- C 类（无指令）明细：前 10 ---');
for (const r of rows.filter(x => !x.hasInstr).slice(0, 10)) {
  console.log(` ${r.stepId} sym=${r.sym}`);
  console.log(`   pre含答案=${r.answerVerbatimInPre} reveal含答案=${r.answerVerbatimInReveal} qmd含sym=${r.symInQmd} 单元含sym=${r.symInUnits}`);
  console.log(`   题面: ${r.preSample}`);
}

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');   // server → Channal_5_Windows → 仓库根
const QUIZ_DIR = path.join(REPO, 'Channal_3_Content', '03_步骤元数据', 'quiz-bank');
const HOLE_RE = /⟦HOLE:([^⟧]+)⟧/g;
const isStr = v => typeof v === 'string' && v.trim() !== '';
let issues = 0;
const err = m => { issues++; console.log('  ! ' + m); };

for (const f of fs.readdirSync(QUIZ_DIR).filter(x => x.endsWith('.yaml')).sort()) {
  let doc;
  try { doc = yaml.load(fs.readFileSync(path.join(QUIZ_DIR, f), 'utf8')); }
  catch (e) { err(`${f}: yaml parse fail ${e.message}`); continue; }
  for (const raw of doc.steps || []) {
    const sid = raw.stepId, who = `${f}/${sid}`;
    const holes = Array.isArray(raw.holes) ? raw.holes : [];
    const hkeys = new Set();
    for (const h of holes) {
      if (isStr(h.key)) hkeys.add(h.key);
      if (h.match === 'candidates') { if (!(h.candidates || []).some(isStr)) err(`${who}: candidates illegal`) }
      else if (!isStr(h.answer)) err(`${who}: missing answer`);
    }
    const inSkel = isStr(raw.skeleton) ? [...String(raw.skeleton).matchAll(HOLE_RE)].map(m => m[1]) : [];
    if (inSkel.length !== holes.length || inSkel.some(k => !hkeys.has(k))) err(`${who}: placeholder mismatch`);
    for (const b of ['sorry','admit','adaptive']) {
      if (isStr(raw.skeleton) && raw.skeleton.includes(b)) err(`${who}: skeleton contains ${b}`);
      if (raw.reference?.code && String(raw.reference.code).includes(b)) err(`${who}: reference contains ${b}`);
    }
    for (const b of ['import ','set_option ']) {
      if (isStr(raw.skeleton) && raw.skeleton.includes(b)) err(`${who}: skeleton contains ${b.trim()}`);
      if (raw.reference?.code && String(raw.reference.code).includes(b)) err(`${who}: reference contains ${b.trim()}`);
    }
    const leakFace = [raw.title, raw.skeleton, ...holes.map(h => h.prompt), ...(raw.blanks || []).map(b => b.prompt)].filter(isStr).join('\n');
    for (const h of holes) {
      const answers = h.match === 'candidates' ? (h.candidates || []) : [h.answer];
      for (const a of answers.filter(isStr)) { const t = a.trim(); if (t.length >= 4 && leakFace.includes(t)) err(`${who}: leak ${t.slice(0,20)}`); }
    }
  }
}
console.log(`STATIC ISSUES = ${issues}`);
process.exit(issues ? 1 : 0);

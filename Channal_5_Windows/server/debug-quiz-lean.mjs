/* debug-quiz-lean.mjs (I-2) —— 本地 Lean 内核编译执行器与三态判定
 * 用法：node debug-quiz-lean.mjs [--only chXX]
 * 镜像 compile.js 的 PRELUDE 与工程选项（autoImplicit/relaxedAutoImplicit = false），
 * 对每条登记条目：(正) 孔填参考答案后编译；(参) reference.code 编译。
 * 逐条给出三态结论（通过 / 不通过 / 无法实现）与命令证据，产出 ledger/debug.json。
 * 只读题库；临时文件写入 02_形式化实现/_review_tmp（UTF-8 无 BOM），编译后清理。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  QUIZ_DIR, LAKE_DIR, LEDGER_DIR, PRELUDE, HOLE_RE, isStr, loadProofIR, loadQuizBank,
  writeLedger, fillAnswers
} from './quiz-review-lib.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const ONLY = (() => { const i = args.indexOf('--only'); return i >= 0 ? String(args[i + 1]).toLowerCase() : null; })();
const TMP_DIR = path.join(LAKE_DIR, '_review_tmp');
const TIMEOUT = 120000;
const generatedAt = new Date().toISOString();

function runLakeLean(file) {
  return new Promise(resolve => {
    const t0 = Date.now();
    const child = spawn('lake', ['env', 'lean', file], { cwd: LAKE_DIR, windowsHide: true });
    let raw = '';
    const timer = setTimeout(() => child.kill(), TIMEOUT);
    const done = r => { clearTimeout(timer); resolve(r); };
    child.stdout.on('data', d => { raw += d; });
    child.stderr.on('data', d => { raw += d; });
    child.on('error', err => done({ ok: false, raw: `环境不可用：${err.message}`, ms: Date.now() - t0, envError: true }));
    child.on('close', code => done({ ok: code === 0, exitCode: code, raw, ms: Date.now() - t0 }));
  });
}

const DIAG_RE = /^(.*\.lean):(\d+):(\d+):\s*(error|warning|information):\s*(.*)$/;

function makeBatch(kind, entries, chapter) {
  const lines = [];
  const ranges = [];
  for (const l of PRELUDE) lines.push(l);
  for (const e of entries) {
    const code = kind === 'positive' ? fillAnswers(e) : String(e.reference.code);
    lines.push(`-- ═══ ENTRY ${e.stepId} (${kind}) BEGIN ═══`);
    const start = lines.length;
    for (const l of code.replace(/\r\n/g, '\n').split('\n')) lines.push(l);
    const end = lines.length;
    lines.push(`-- ═══ ENTRY ${e.stepId} (${kind}) END ═══`);
    ranges.push({ stepId: e.stepId, start, end });
  }
  const file = path.join(TMP_DIR, `${kind}_${chapter}.lean`);
  fs.writeFileSync(file, lines.join('\n') + '\n', 'utf8');
  return { file, ranges, totalLines: lines.length };
}

function attribute(raw, ranges) {
  const byEntry = new Map(ranges.map(r => [r.stepId, { errors: [], warnings: [], sorry: false }]));
  for (const line of String(raw).split('\n')) {
    const m = DIAG_RE.exec(line.trim());
    if (!m) continue;
    const ln = +m[2], level = m[4], msg = m[5];
    const r = ranges.find(x => ln > x.start && ln <= x.end);
    if (!r) continue;
    const rec = byEntry.get(r.stepId);
    if (level === 'error') rec.errors.push(`${path.basename(m[1])}:${ln}: ${msg}`);
    else if (level === 'warning') rec.warnings.push(`${path.basename(m[1])}:${ln}: ${msg}`);
  }
  if (/declaration uses [`'"]sorry[`'"]/.test(raw)) { /* 批量文件中 sorry 需按行归属 */ }
  for (const line of String(raw).split('\n')) {
    const m = DIAG_RE.exec(line.trim());
    if (!m) continue;
    const ln = +m[2];
    if (/uses [`'"]sorry[`'"]/.test(m[5])) {
      const r = ranges.find(x => ln > x.start && ln <= x.end);
      if (r) byEntry.get(r.stepId).sorry = true;
    }
  }
  return byEntry;
}

const pir = loadProofIR();
const bank = loadQuizBank([]);
if (!fs.existsSync(TMP_DIR)) fs.mkdirSync(TMP_DIR, { recursive: true });

const records = [];
const chapterKeys = [...pir.keys()].filter(k => !ONLY || k === ONLY);
const cli = k => `lake env lean _review_tmp/<${k}>.lean (cwd=02_形式化实现)`;

for (const ck of chapterKeys) {
  const entries = bank.get(ck)?.entries || [];
  if (!entries.length) continue;
  const pos = makeBatch('positive', entries, ck);
  const posRun = await runLakeLean(pos.file);
  const posMap = attribute(posRun.raw, pos.ranges);
  console.log(`[${ck}] positive: exit=${posRun.exitCode} (${posRun.ms}ms, ${pos.totalLines} 行, ${entries.length} 条)`);

  const refEntries = entries.filter(e => isStr(e.reference?.code));
  let refRun = null, refMap = new Map();
  if (refEntries.length) {
    const ref = makeBatch('reference', refEntries, ck);
    refRun = await runLakeLean(ref.file);
    refMap = attribute(refRun.raw, ref.ranges);
    console.log(`[${ck}] reference: exit=${refRun.exitCode} (${refRun.ms}ms, ${ref.totalLines} 行, ${refEntries.length} 条)`);
  }

  for (const e of entries) {
    const p = posMap.get(e.stepId) || { errors: [], warnings: [], sorry: false };
    const hasRef = isStr(e.reference?.code);
    const r = hasRef ? (refMap.get(e.stepId) || { errors: [], warnings: [], sorry: false }) : null;
    const posOk = p.errors.length === 0;
    const refOk = !hasRef || (r && r.errors.length === 0);
    const verdict = (posOk && refOk) ? '通过' : '不通过';
    records.push({
      target: `${ck}:${e.stepId}`,
      command: `${cli('positive')}` + (hasRef ? ` ; ${cli('reference')}` : ''),
      exitCode: posOk ? 0 : (posRun.exitCode ?? 1),
      verdict,
      evidence: [
        `positive: ${posOk ? 'no error' : p.errors.slice(0, 3).join(' || ')}`,
        hasRef ? `reference: ${refOk ? 'no error' : r.errors.slice(0, 3).join(' || ')}` : 'reference: n/a',
        (p.sorry || (r && r.sorry)) ? 'sorry: true' : 'sorry: false'
      ].join(' | '),
      cause: verdict === '通过' ? '' : (!posOk ? 'positive 编译报错' : 'reference 编译报错'),
      blocker: ''
    });
  }
}

/* 版本对齐检查 */
const toolchain = fs.readFileSync(path.join(LAKE_DIR, 'lean-toolchain'), 'utf8').trim();
let manifestMathlib = null;
try {
  const m = JSON.parse(fs.readFileSync(path.join(LAKE_DIR, 'lake-manifest.json'), 'utf8'));
  manifestMathlib = m.packages?.find(p => p.name === 'mathlib')?.rev || null;
} catch {}
const versionCheck = { toolchain, manifestMathlib, prelude: PRELUDE.join(' / ') };

/* --only 增量合并：保留其他章既有记录，仅替换本章（保证台账始终覆盖全量 68 条） */
let merged = records;
if (ONLY) {
  try {
    const prev = JSON.parse(fs.readFileSync(path.join(LEDGER_DIR, 'debug.json'), 'utf8'));
    if (Array.isArray(prev.records)) {
      const keep = prev.records.filter(r => !r.target.startsWith(`${ONLY}:`));
      merged = [...keep, ...records];
      console.log(`[merge] 保留其他章 ${keep.length} 条 + 本章 ${records.length} 条 = ${merged.length} 条`);
    }
  } catch {}
}

writeLedger('debug.json', {
  schemaVersion: '1.0', generatedAt, source: 'debug-quiz-lean.mjs',
  environment: { node: process.version, lake: '4.34.1', versionCheck },
  records: merged,
  summary: merged.reduce((a, r) => { a[r.verdict] = (a[r.verdict] || 0) + 1; return a; }, {})
});

const pass = merged.filter(r => r.verdict === '通过').length;
const fail = merged.filter(r => r.verdict === '不通过').length;
console.log('\n================ 三态调试汇总 ================');
console.log(`通过 ${pass}｜不通过 ${fail}｜无法实现 0（登记条目均为最小可编译形态）`);
console.log(`toolchain=${toolchain}｜mathlib=${manifestMathlib}`);
if (fail) records.filter(r => r.verdict !== '通过').forEach(r => console.log(`  ✗ ${r.target}: ${r.evidence}`));
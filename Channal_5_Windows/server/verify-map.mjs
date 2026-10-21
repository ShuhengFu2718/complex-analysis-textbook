// verify-map.mjs - 教材↔网页双向映射核查器（task 4.4/4.5/4.6/7.2）
// 基准：冻结 map-manifest.json（唯一基准，全量重扫不抽样）
// book→web: 清单条目 → API 存在性+内容非空（quiz 200 且 mode 合法；textbook 200 且 markdown 非空且标题命中）
// web→book: quiz-bank 全部 stepId + qmd H2/H3 标题 → 清单可定位唯一条目
// 退出码: 0=达标(缺失=0且多余=0) / 1=差异 / 2=环境故障
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const argIdx = process.argv.indexOf('--manifest');
const mfPath = argIdx > 0 ? path.resolve(process.argv[argIdx + 1]) : path.join(ROOT, '.codeartsdoer', 'specs', 'final_delivery_sync', 'map-manifest.json');
const argOut = process.argv.includes('--out') ? path.resolve(process.argv[process.argv.indexOf('--out') + 1]) : null;
const PORT = 5175;
const BASE = `http://localhost:${PORT}`;

const norm = (s) => String(s).replace(/\s+/g, '').toLowerCase();

// ---------- preflight: port free check (avoid killing foreign sessions)
async function portBusy() {
  try { const r = await fetch(`${BASE}/api/me`); return r.ok || r.status < 500; } catch { return false; }
}

let srv = null;
async function startServer() {
  if (await portBusy()) { console.error('[ENV] port 5175 busy - handle residual process first'); process.exit(2); }
  srv = spawn('node', ['index.js'], { cwd: __dirname, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore', windowsHide: true });
  const ok = await new Promise((r) => {
    const t = setInterval(async () => { try { const x = await fetch(`${BASE}/api/me`); if (x.ok) { clearInterval(t); r(true); } } catch {} }, 1000);
    setTimeout(() => { clearInterval(t); r(false); }, 30000);
  });
  if (!ok) { console.error('[ENV] server not ready in 30s'); process.exit(2); }
}
function stopServer() { if (srv) { try { srv.kill(); } catch {} } }

// ---------- load manifest (frozen)
await startServer();
const m = JSON.parse(fs.readFileSync(mfPath, 'utf8'));
if (m.status !== 'frozen') { console.error('[ENV] manifest not frozen'); process.exit(2); }
const entries = m.entries;

// ---------- quiz-bank level ids (server-side authority for level mode)
const qbDir = path.join(ROOT, 'Channal_3_Content', '03_步骤元数据', 'quiz-bank');
const qbLevelIds = new Set();
for (const f of fs.existsSync(qbDir) ? fs.readdirSync(qbDir).filter((x) => /^Ch\d+\.yaml$/.test(x)) : []) {
  const doc = yaml.load(fs.readFileSync(path.join(qbDir, f), 'utf8'));
  for (const s of (doc && doc.steps) || []) if (s && s.stepId) qbLevelIds.add(s.stepId);
}

// ---------- qmd section inventory (web→book source)
const qmdDir = path.join(ROOT, 'Channal_3_Content', '01_教材正文');
const qmdSections = []; // {file, ch, line, title}
for (const f of fs.existsSync(qmdDir) ? fs.readdirSync(qmdDir).filter((x) => /Ch\d{2}_.*\.qmd$/.test(x)).sort() : []) {
  const ch = f.match(/Ch(\d{2})/)[1];
  const lines = fs.readFileSync(path.join(qmdDir, f), 'utf8').split(/\r?\n/);
  let inFront = false; let frontDone = false;
  lines.forEach((line, i) => {
    if (!frontDone && line.trim() === '---') { if (!inFront) { inFront = true; return; } frontDone = true; return; }
    if (inFront && !frontDone) return;
    const hm = line.match(/^(#{2,3})\s+(.*)$/);
    if (hm) qmdSections.push({ file: `Channal_3_Content/01_教材正文/${f}`, ch, line: i + 1, title: hm[2].trim() });
  });
}

const results = { manifestVersion: m.manifestVersion, generatedAt: new Date().toISOString(), bookToWeb: null, webToBook: null, uniqueness: null, exemptList: [], verdict: null };

// ---------- book -> web
const b2w = { total: 0, ok: 0, missing: [], freeMode: [], anomalies: [] };
const stepKeyCount = new Map();
for (const e of entries) {
  if (e.kind === 'pdf-reference' || e.kind === 'outline-section') { results.exemptList.push({ entryId: e.entryId, kind: e.kind, panelRef: e.panelRef }); continue; }
  b2w.total++;
  try {
    if (e.webAnchor.type === 'quiz') {
      if (e.kind === 'step') stepKeyCount.set(e.webAnchor.key, (stepKeyCount.get(e.webAnchor.key) || 0) + 1);
      const r = await fetch(`${BASE}/api/quiz/${encodeURIComponent(e.webAnchor.key)}`);
      if (r.status === 404) { b2w.missing.push({ entryId: e.entryId, key: e.webAnchor.key, why: 'quiz 404' }); continue; }
      const j = await r.json();
      if (j.mode === 'free') {
        if (qbLevelIds.has(e.webAnchor.key)) { b2w.anomalies.push({ entryId: e.entryId, key: e.webAnchor.key, why: 'level-misconfigured-as-free (quiz-bank has entry)' }); continue; }
        b2w.freeMode.push(e.webAnchor.key); b2w.ok++; continue;
      }
      if (j.mode === 'level') { b2w.ok++; continue; }
      b2w.missing.push({ entryId: e.entryId, key: e.webAnchor.key, why: `unexpected mode=${j.mode}` });
    } else if (e.webAnchor.type === 'textbook') {
      const r = await fetch(`${BASE}/api/textbook/${encodeURIComponent(e.webAnchor.key)}`);
      if (r.status !== 200) { b2w.missing.push({ entryId: e.entryId, key: e.webAnchor.key, why: `textbook ${r.status}` }); continue; }
      const j = await r.json();
      if (!j.markdown || !j.markdown.length) { b2w.missing.push({ entryId: e.entryId, key: e.webAnchor.key, why: 'empty markdown' }); continue; }
      if (e.kind === 'qmd-section') {
        const hit = j.markdown.includes(e.bookAnchor.title) || norm(j.markdown).includes(norm(e.bookAnchor.title));
        if (!hit) { b2w.missing.push({ entryId: e.entryId, key: e.webAnchor.key, why: `title not in markdown: ${e.bookAnchor.title}` }); continue; }
      }
      b2w.ok++;
    }
  } catch (err) { b2w.missing.push({ entryId: e.entryId, key: e.webAnchor && e.webAnchor.key, why: `fetch error: ${err.message}` }); }
}

// ---------- web -> book
const w2b = { total: 0, ok: 0, missing: [] };
for (const sid of qbLevelIds) {
  w2b.total++;
  const hit = entries.filter((e) => e.kind === 'step' && e.webAnchor.key === sid);
  if (hit.length !== 1) { w2b.missing.push({ webKey: sid, why: `kind=step entries found=${hit.length} (expect 1)` }); continue; }
  w2b.ok++;
}
for (const s of qmdSections) {
  w2b.total++;
  const hit = entries.filter((e) => e.kind === 'qmd-section' && e.bookAnchor.file === s.file && e.bookAnchor.locator === `line=${s.line}`);
  if (hit.length !== 1) { w2b.missing.push({ webKey: `${s.file}#L${s.line}:${s.title}`, why: `qmd-section entries found=${hit.length} (expect 1)` }); continue; }
  w2b.ok++;
}

// ---------- uniqueness
const uniq = { ok: true, violations: [] };
for (const [k, c] of stepKeyCount) if (c !== 1) { uniq.ok = false; uniq.violations.push({ type: 'quiz-anchor', key: k, count: c }); }
const secSeen = new Map();
for (const e of entries) if (e.kind === 'qmd-section') {
  const k = `${e.bookAnchor.file}|${e.bookAnchor.locator}`;
  secSeen.set(k, (secSeen.get(k) || 0) + 1);
}
for (const [k, c] of secSeen) if (c !== 1) { uniq.ok = false; uniq.violations.push({ type: 'qmd-section-anchor', key: k, count: c }); }

// ---------- verdict
const diffCount = b2w.missing.length + b2w.anomalies.length + w2b.missing.length + (uniq.ok ? 0 : uniq.violations.length);
results.bookToWeb = b2w; results.webToBook = w2b; results.uniqueness = uniq;
results.verdict = diffCount === 0 ? 'PASS' : 'DIFF';
results.differenceCount = diffCount;

const outPath = argOut || path.join(ROOT, '.codeartsdoer', 'specs', 'final_delivery_sync', 'reports', `map-report-${m.manifestVersion}.json`);
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(results, null, 2), 'utf8');
console.log(`b2w: total=${b2w.total} ok=${b2w.ok} missing=${b2w.missing.length} anomalies=${b2w.anomalies.length} free=${b2w.freeMode.length}`);
console.log(`w2b: total=${w2b.total} ok=${w2b.ok} missing=${w2b.missing.length}`);
console.log(`uniqueness: ok=${uniq.ok} violations=${uniq.violations.length}`);
console.log(`exempt list: ${results.exemptList.length}`);
console.log(`VERDICT: ${results.verdict} (diff=${diffCount}) report=${outPath}`);
stopServer();
process.exit(diffCount === 0 ? 0 : 1);
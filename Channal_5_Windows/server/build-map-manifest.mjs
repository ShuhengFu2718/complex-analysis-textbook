// build-map-manifest.mjs -教材↔网页双向映射清单构建器（task 4.1）
// 采集：proof-ir steps/theorems + qmd 章节结构 + Text/ PDF + 大纲条目 → map-manifest.json (draft)
// 只读采集；不触碰判定链路。解析失败文件列入 parseIssues 不中断。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const argOut = process.argv.includes('--out')
  ? path.resolve(process.argv[process.argv.indexOf('--out') + 1])
  : path.resolve(ROOT, '.codeartsdoer', 'specs', 'final_delivery_sync', 'map-manifest.json');

const entries = [];
const parseIssues = [];
const pad2 = (n) => String(n).padStart(2, '0');

// ---------------- 1) proof-ir: theorems + steps (authoritative step ids)
const pirDir = path.join(ROOT, 'Channal_3_Content', '03_步骤元数据', 'proof-ir');
const pirFiles = fs.existsSync(pirDir) ? fs.readdirSync(pirDir).filter((f) => /^Ch\d+\.yaml$/.test(f)).sort() : [];
for (const f of pirFiles) {
  const full = path.join(pirDir, f);
  try {
    const doc = yaml.load(fs.readFileSync(full, 'utf8'));
    const ch = pad2(doc && doc.chapter != null ? doc.chapter : f.match(/Ch(\d+)/)[1]);
    const thms = Array.isArray(doc && doc.theorems) ? doc.theorems : [];
    entries.push({
      entryId: `pir-ch${ch}`,
      kind: 'pir-chapter',
      bookAnchor: { file: `Channal_3_Content/03_步骤元数据/proof-ir/${f}`, locator: `chapter=${ch}`, title: doc && doc.title ? String(doc.title) : f },
      webAnchor: { type: 'textbook', endpoint: `/api/textbook/ch${ch}`, key: `ch${ch}` },
      coverageType: 'direct', panelRef: null, steps: []
    });
    for (const t of thms) {
      if (!t || !t.id) continue;
      entries.push({
        entryId: `thm-${t.id}`,
        kind: 'theorem',
        bookAnchor: { file: `Channal_3_Content/03_步骤元数据/proof-ir/${f}`, locator: `theorems[id=${t.id}]`, title: t.label ? String(t.label) : t.id },
        webAnchor: { type: 'textbook', endpoint: `/api/textbook/ch${ch}`, key: `ch${ch}` },
        coverageType: 'direct', panelRef: null, steps: []
      });
      const steps = Array.isArray(t.steps) ? t.steps : [];
      for (const s of steps) {
        if (!s || !s.id) continue;
        entries.push({
          entryId: `step-${s.id}`,
          kind: 'step',
          bookAnchor: { file: `Channal_3_Content/03_步骤元数据/proof-ir/${f}`, locator: `theorems[id=${t.id}]/steps[id=${s.id}]`, title: `${t.id}/${s.id}` },
          webAnchor: { type: 'quiz', endpoint: `/api/quiz/${s.id}`, key: s.id },
          coverageType: 'direct', panelRef: null, steps: []
        });
      }
    }
  } catch (e) {
    parseIssues.push({ file: `proof-ir/${f}`, issue: String(e.message || e) });
  }
}

// ---------------- 2) qmd 章节结构（H2/H3 标题） + step id 引用交叉
const qmdDir = path.join(ROOT, 'Channal_3_Content', '01_教材正文');
const qmdFiles = fs.existsSync(qmdDir) ? fs.readdirSync(qmdDir).filter((f) => f.endsWith('.qmd')).sort() : [];
for (const f of qmdFiles) {
  const full = path.join(qmdDir, f);
  const m = f.match(/Ch(\d{2})/);
  if (!m) { parseIssues.push({ file: `01_教材正文/${f}`, issue: 'chapter number not parsable from filename' }); continue; }
  const ch = m[1];
  try {
    const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/);
    let inFront = false; let frontDone = false;
    lines.forEach((line, i) => {
      if (!frontDone && line.trim() === '---') { if (!inFront) { inFront = true; return; } else { frontDone = true; return; } }
      if (!frontDone && inFront) return;
      const hm = line.match(/^(#{2,3})\s+(.*)$/);
      if (hm) {
        entries.push({
          entryId: `qmd-ch${ch}-l${i + 1}`,
          kind: 'qmd-section',
          bookAnchor: { file: `Channal_3_Content/01_教材正文/${f}`, locator: `line=${i + 1}`, title: hm[2].trim() },
          webAnchor: { type: 'textbook', endpoint: `/api/textbook/ch${ch}`, key: `ch${ch}` },
          coverageType: 'direct', panelRef: null, steps: []
        });
      }
      const sid = line.match(/ch\d{2}-[a-zA-Z0-9-]+/g);
      if (sid) {
        for (const s of sid) {
          entries.push({
            entryId: `qmdref-ch${ch}-l${i + 1}-${s}`,
            kind: 'qmd-step-ref',
            bookAnchor: { file: `Channal_3_Content/01_教材正文/${f}`, locator: `line=${i + 1}`, title: s },
            webAnchor: { type: 'quiz', endpoint: `/api/quiz/${s}`, key: s },
            coverageType: 'direct', panelRef: null, steps: []
          });
        }
      }
    });
  } catch (e) {
    parseIssues.push({ file: `01_教材正文/${f}`, issue: String(e.message || e) });
  }
}

// ---------------- 3) Text/ PDF 参考书（文件级登记，覆盖类型占位待小组评定）
const textDir = path.join(ROOT, 'Text');
if (fs.existsSync(textDir)) {
  for (const f of fs.readdirSync(textDir).filter((x) => x.toLowerCase().endsWith('.pdf')).sort()) {
    entries.push({
      entryId: `pdf-${f.replace(/[^A-Za-z0-9]+/g, '-').slice(0, 60)}`,
      kind: 'pdf-reference',
      bookAnchor: { file: `Text/${f}`, locator: 'file', title: f.replace(/\.pdf$/i, '') },
      webAnchor: { type: 'none', endpoint: null, key: null },
      coverageType: 'reference', panelRef: null, steps: []
    });
  }
} else { parseIssues.push({ file: 'Text/', issue: 'directory missing' }); }

// ---------------- 4) 大纲条目（H2 标题）
const outlineFile = path.join(ROOT, 'Channal_1_Outline', 'Channel1_教程开发大纲.md');
if (fs.existsSync(outlineFile)) {
  const lines = fs.readFileSync(outlineFile, 'utf8').split(/\r?\n/);
  lines.forEach((line, i) => {
    const hm = line.match(/^##\s+(.*)$/);
    if (hm) {
      entries.push({
        entryId: `outline-l${i + 1}`,
        kind: 'outline-section',
        bookAnchor: { file: 'Channal_1_Outline/Channel1_教程开发大纲.md', locator: `line=${i + 1}`, title: hm[1].trim() },
        webAnchor: { type: 'none', endpoint: null, key: null },
        coverageType: 'exempt-pending', panelRef: null, steps: []
      });
    }
  });
} else { parseIssues.push({ file: 'Channal_1_Outline/Channel1_教程开发大纲.md', issue: 'file missing' }); }

// ---------------- emit
const manifest = {
  manifestVersion: 'draft-v0',
  status: 'draft',
  generatedAt: new Date().toISOString(),
  entriesTotal: entries.length,
  parseIssuesTotal: parseIssues.length,
  parseIssues,
  entries
};
fs.mkdirSync(path.dirname(argOut), { recursive: true });
fs.writeFileSync(argOut, JSON.stringify(manifest, null, 2), 'utf8');
const byKind = {};
for (const e of entries) byKind[e.kind] = (byKind[e.kind] || 0) + 1;
console.log(`map-manifest written: ${argOut}`);
console.log(`entriesTotal=${entries.length} byKind=${JSON.stringify(byKind)} parseIssues=${parseIssues.length}`);
process.exit(0);
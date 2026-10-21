// apply-exempt-adjudication.mjs - DELIB-20261012-02 执行：回填豁免 + 冻结 v1
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const mf = path.join(ROOT, '.codeartsdoer', 'specs', 'final_delivery_sync', 'map-manifest.json');
const m = JSON.parse(fs.readFileSync(mf, 'utf8'));
if (m.status === 'frozen') { console.log('already frozen, abort'); process.exit(2); }

const pdfReason = '参考书源素材，网页无书目呈现位且受版权保护不得上线；内容经 7 章 qmd 教材正文吸收承载；3 份 Needham 文件属同书多版本（覆盖核算按书目去重）；《形式逻辑》《数学物理方法》为开发方法论/工具参考件';
const outlineReason = '开发指导过程文档，非教材教学内容，交付内容以 qmd 正文承载';
let exempted = 0; let keptDirect = 0;
for (const e of m.entries) {
  if (e.kind === 'pdf-reference') {
    e.coverageType = 'exempt'; e.panelRef = 'DELIB-20261012-02'; e.exemptReason = pdfReason; exempted++;
  } else if (e.kind === 'outline-section') {
    e.coverageType = 'exempt'; e.panelRef = 'DELIB-20261012-02'; e.exemptReason = outlineReason; exempted++;
  } else { keptDirect++; }
}
m.status = 'frozen';
m.manifestVersion = m.manifestVersion === 'draft-v0' ? 'v1' : 'v2';
m.generatedAt = new Date().toISOString();
m.frozenBy = 'DELIB-20261012-02';
m.exemptTotal = exempted;
fs.writeFileSync(mf, JSON.stringify(m, null, 2), 'utf8');
console.log(`frozen v1: entries=${m.entries.length} exempt=${exempted} kept=${keptDirect} parseIssues=${m.parseIssuesTotal}`);
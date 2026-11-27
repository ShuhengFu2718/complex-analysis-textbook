/**
 * build-report.mjs —— 由测试结果生成自包含 HTML 报告
 *
 * 用法：
 *   node tools/qa/build-report.mjs --round 01 [--out <path>]
 *
 * 输入：
 *   tmp/qa-harness/<round>/<lane>/evidence/results.jsonl   结构化执行结果
 *   .codeartsdoer/specs/continuous_qa/ledger/*.md           台账（缺陷/未解决/轮次报告）
 *
 * 输出：
 *   .codeartsdoer/specs/continuous_qa/report/index.html    单文件、零外部依赖
 *
 * 设计约束：
 *   · 自包含：内联 CSS/JS，不引用任何 CDN 或本地资源，双击即可打开；
 *   · 可发布：整个 report/ 目录可作为静态站点直接部署；
 *   · 数据驱动：所有数字从 results.jsonl 与台账解析，不硬编码。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..');
const specRoot = path.join(repoRoot, '.codeartsdoer', 'specs', 'continuous_qa');
const ledgerDir = path.join(specRoot, 'ledger');
const reportDir = path.join(specRoot, 'report');

function parseArgs(argv) {
  const args = { round: '', out: path.join(reportDir, 'index.html') };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--round') args.round = argv[++i];
    else if (argv[i] === '--out') args.out = path.resolve(argv[++i]);
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));

/* ---------------- 1. 采集执行结果 ---------------- */

function collectRounds() {
  const harness = path.join(repoRoot, 'tmp', 'qa-harness');
  if (!fs.existsSync(harness)) return [];
  return fs.readdirSync(harness, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => d.name)
    .sort();
}

function readJsonl(file) {
  if (!fs.existsSync(file)) return [];
  const raw = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
  const out = [];
  for (const line of raw.split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    try { out.push(JSON.parse(t)); } catch { /* 跳过损坏行 */ }
  }
  return out;
}

const rounds = collectRounds();
const byRound = new Map();

for (const round of rounds) {
  const roundDir = path.join(repoRoot, 'tmp', 'qa-harness', round);
  const lanes = fs.readdirSync(roundDir, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => d.name)
    .sort();
  const laneData = [];
  for (const lane of lanes) {
    const res = readJsonl(path.join(roundDir, lane, 'evidence', 'results.jsonl'));
    if (!res.length) continue;
    const passed = res.reduce((a, r) => a + (r.passedCount ?? r.passedAssertions?.length ?? 0), 0);
    const failed = res.reduce((a, r) => a + (r.failedCount ?? r.failedAssertions?.length ?? 0), 0);
    const red = res.filter(r => r.exitCode !== 0 || r.timedOut);
    laneData.push({
      lane,
      scripts: res.length,
      passed,
      failed,
      redScripts: red.length,
      durationMs: res.reduce((a, r) => a + (r.durationMs || 0), 0),
      items: res.map(r => ({
        name: r.name,
        exitCode: r.exitCode,
        timedOut: !!r.timedOut,
        durationMs: r.durationMs,
        passed: (r.passedCount ?? r.passedAssertions?.length ?? 0),
        failed: (r.failedCount ?? r.failedAssertions?.length ?? 0),
        summary: r.summaryTail || '',
        failedItems: r.failedAssertions || [],
        stdoutFile: r.stdoutFile || '',
        stderrFile: r.stderrFile || ''
      }))
    });
  }
  if (laneData.length) byRound.set(round, laneData);
}

/* ---------------- 2. 解析台账 ---------------- */

function readLedger(name) {
  const p = path.join(ledgerDir, name);
  if (!fs.existsSync(p)) return '';
  return fs.readFileSync(p, 'utf8').replace(/^﻿/, '');
}

const defectsMd = readLedger('defects.md');
const unresolvedMd = readLedger('unresolved.md');
const indexMd = readLedger('INDEX.md');

/** 去掉围栏代码块，避免把文档里的示例模板误当成真实条目 */
function stripFences(md) {
  return String(md || '').replace(/```[\s\S]*?```/g, '');
}

/** 解析缺陷总池中的条目（形如 ### QA-01-api-001 [P1] 标题） */
function parseDefects(rawMd) {
  const md = stripFences(rawMd);
  const items = [];
  const re = /^###\s+(QA-[^\s]+)\s+\[(P[0-3])\]\s*(.+)$/gm;
  let m;
  while ((m = re.exec(md)) !== null) {
    const start = m.index;
    const nextIdx = md.indexOf('\n### ', start + 1);
    const body = md.slice(start, nextIdx === -1 ? md.length : nextIdx);
    const statusM = body.match(/状态\*\*：\s*([A-Z_]+)/);
    const laneM = body.match(/泳道\*\*：\s*([a-z0-9-]+)/);
    const evidenceM = body.match(/证据\*\*：\s*`?([^`\n]+)`?/);
    const titleM = body.match(/标题\*\*：\s*(.+)/);
    items.push({
      id: m[1],
      level: m[2],
      title: (titleM?.[1] || m[3]).trim(),
      status: statusM?.[1] || 'OPEN',
      lane: laneM?.[1] || '-',
      evidence: evidenceM?.[1]?.trim() || '',
      body: body.trim()
    });
  }
  /* 台账主体用表格登记 P1/P2/P3 条目：| QA-01-api-001 | 泳道 | 标题 | 根因 | 状态 |
     级别不在行内，而由所在小节标题（## P1 缺陷 / ## P2 缺陷 / ## P3 缺陷）给出。 */
  const seen = new Set(items.map(i => i.id));
  const lines = md.split(/\r?\n/);
  let curLevel = 'P2';
  for (const line of lines) {
    const secM = line.match(/^##\s+P([0-3])\s*缺陷/);
    if (secM) { curLevel = 'P' + secM[1]; continue; }
    const r = line.match(/^\|\s*(QA-01-[a-z0-9-]+)\s*\|\s*([^|]*)\|\s*([^|]*)\|\s*([^|]*)\|\s*(VERIFIED|FIXED|OPEN|DEFERRED|WONT_FIX)\s*\|\s*$/);
    if (!r) continue;
    const id = r[1].trim();
    if (seen.has(id)) continue;   /* 已由 ### 条目收录 */
    seen.add(id);
    const title = r[3].trim();
    const lvlM = title.match(/\[(P[0-3])\]/);
    items.push({
      id,
      level: lvlM ? lvlM[1] : curLevel,
      title: title.replace(/\[P[0-3]\]/g, '').trim(),
      status: r[5].trim(),
      lane: (r[2].trim() || '-').split(/\s+/)[0],
      evidence: '',
      body: `**根因**：${r[4].trim() || '—'}`
    });
  }
  return items;
}

/** 解析无法处理台账条目 */
function parseUnresolved(rawMd) {
  const md = stripFences(rawMd);
  const items = [];
  const re = /^###\s+(U-[^\s]+)\s+\[(P[0-3])\]\s*(.+)$/gm;
  let m;
  while ((m = re.exec(md)) !== null) {
    const start = m.index;
    const nextIdx = md.indexOf('\n### ', start + 1);
    const body = md.slice(start, nextIdx === -1 ? md.length : nextIdx);
    const statusM = body.match(/状态\*\*：\s*([A-Z_]+)/);
    const reasonM = body.match(/无法处理的原因\*\*：\s*(.+)/);
    items.push({
      id: m[1], level: m[2], title: m[3].trim(),
      status: statusM?.[1] || 'OPEN',
      reason: reasonM?.[1]?.trim() || '',
      body: body.trim()
    });
  }
  return items;
}

const defects = parseDefects(defectsMd);
const unresolved = parseUnresolved(unresolvedMd);

/* ---------------- 3. 统计 ---------------- */

const totals = { rounds: 0, scripts: 0, passed: 0, failed: 0, durationMs: 0, redScripts: 0 };
for (const [round, lanes] of byRound) {
  totals.rounds++;
  for (const l of lanes) {
    totals.scripts += l.scripts;
    totals.passed += l.passed;
    totals.failed += l.failed;
    totals.durationMs += l.durationMs;
    totals.redScripts += l.redScripts;
  }
}
const openDefects = defects.filter(d => d.status !== 'CLOSED');
const openUnresolved = unresolved.filter(u => u.status !== 'CLOSED');

/* ---------------- 4. 生成 HTML ---------------- */

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function levelChip(level) {
  const map = { P0: 'crit', P1: 'high', P2: 'mid', P3: 'low' };
  return `<span class="chip ${map[level] || 'low'}">${esc(level)}</span>`;
}

function statusChip(status) {
  const map = { OPEN: 'open', FIXED: 'fixed', VERIFIED: 'ok', CLOSED: 'closed', DEFERRED: 'defer' };
  return `<span class="chip st-${map[status] || 'open'}">${esc(status)}</span>`;
}

function roundSection(round, lanes) {
  const rPassed = lanes.reduce((a, l) => a + l.passed, 0);
  const rFailed = lanes.reduce((a, l) => a + l.failed, 0);
  const rRed = lanes.reduce((a, l) => a + l.redScripts, 0);
  const rDur = lanes.reduce((a, l) => a + l.durationMs, 0);
  return `
  <section class="round" id="round-${esc(round)}">
    <h2><span class="round-no">round-${esc(round)}</span>
      <span class="round-sum ${rFailed || rRed ? 'bad' : 'good'}">断言 ${rPassed + rFailed} · 通过 ${rPassed} · 失败 ${rFailed} · 红灯脚本 ${rRed} · ${(rDur / 1000).toFixed(1)}s</span>
    </h2>
    ${lanes.map(l => `
    <article class="lane">
      <h3>${esc(l.lane)}<span class="lane-sum">${l.scripts} 脚本 · ${l.passed} 通过 · ${l.failed} 失败 · ${(l.durationMs / 1000).toFixed(1)}s</span></h3>
      <table>
        <thead><tr><th>脚本</th><th>退出码</th><th>通过</th><th>失败</th><th>耗时</th><th>摘要</th></tr></thead>
        <tbody>
        ${l.items.map(it => `
          <tr class="${it.exitCode !== 0 || it.timedOut ? 'row-bad' : ''}">
            <td class="mono">${esc(it.name)}</td>
            <td>${it.timedOut ? '<span class="chip crit">TIMEOUT</span>' : it.exitCode === 0 ? '<span class="chip ok">0</span>' : `<span class="chip crit">${esc(it.exitCode)}</span>`}</td>
            <td class="num">${it.passed}</td>
            <td class="num ${it.failed ? 'bad' : ''}">${it.failed}</td>
            <td class="num">${(it.durationMs / 1000).toFixed(1)}s</td>
            <td class="muted">${esc(it.summary)}</td>
          </tr>
          ${it.failedItems.length ? `<tr><td colspan="6" class="fail-detail">${it.failedItems.map(f => `<div>· ${esc(f)}</div>`).join('')}</td></tr>` : ''}
        `).join('')}
        </tbody>
      </table>
    </article>`).join('')}
  </section>`;
}

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>持续质量闭环 · 测试结果报告</title>
<style>
  :root{
    --bg:#0f1115; --panel:#171a21; --panel2:#1e222b; --line:#2a2f3a;
    --fg:#e6e8ee; --muted:#98a0b3; --accent:#5b9cff;
    --ok:#3ecf8e; --warn:#f2b544; --crit:#ff5d6c; --mid:#7aa2f7;
  }
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:var(--fg);
       font:14px/1.6 -apple-system,"Segoe UI","Microsoft YaHei",Roboto,sans-serif}
  .wrap{max-width:1180px;margin:0 auto;padding:28px 20px 80px}
  header{border-bottom:1px solid var(--line);padding-bottom:18px;margin-bottom:22px}
  h1{font-size:22px;margin:0 0 6px}
  .sub{color:var(--muted);font-size:13px}
  h2{font-size:16px;margin:28px 0 10px;display:flex;align-items:center;gap:12px;flex-wrap:wrap}
  h3{font-size:14px;margin:18px 0 8px;color:var(--accent);display:flex;gap:10px;align-items:baseline}
  .round-no{font-family:ui-monospace,Consolas,monospace}
  .round-sum,.lane-sum{font-size:12px;color:var(--muted);font-weight:400;font-family:ui-monospace,Consolas,monospace}
  .cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:8px}
  .card{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:14px 16px}
  .card .k{color:var(--muted);font-size:12px}
  .card .v{font-size:24px;font-weight:600;font-family:ui-monospace,Consolas,monospace;margin-top:4px}
  .good{color:var(--ok)} .bad{color:var(--crit)} .warn{color:var(--warn)}
  .lane{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:4px 16px 16px;margin-bottom:14px}
  table{width:100%;border-collapse:collapse;font-size:13px}
  th,td{text-align:left;padding:7px 10px;border-bottom:1px solid var(--line);vertical-align:top}
  th{color:var(--muted);font-weight:500;font-size:12px}
  td.num{text-align:right;font-family:ui-monospace,Consolas,monospace}
  tr.row-bad td{background:rgba(255,93,108,.07)}
  td.fail-detail{color:var(--crit);font-family:ui-monospace,Consolas,monospace;font-size:12px}
  .mono{font-family:ui-monospace,Consolas,monospace}
  .muted{color:var(--muted)}
  .chip{display:inline-block;padding:1px 8px;border-radius:99px;font-size:11px;
        font-family:ui-monospace,Consolas,monospace;border:1px solid transparent}
  .chip.ok{background:rgba(62,207,142,.14);color:var(--ok);border-color:rgba(62,207,142,.3)}
  .chip.crit{background:rgba(255,93,108,.14);color:var(--crit);border-color:rgba(255,93,108,.3)}
  .chip.high{background:rgba(242,181,68,.14);color:var(--warn);border-color:rgba(242,181,68,.3)}
  .chip.mid{background:rgba(122,162,247,.14);color:var(--mid);border-color:rgba(122,162,247,.3)}
  .chip.low{background:rgba(152,160,179,.12);color:var(--muted);border-color:rgba(152,160,179,.3)}
  .chip.open{background:rgba(255,93,108,.14);color:var(--crit)}
  .chip.fixed{background:rgba(242,181,68,.14);color:var(--warn)}
  .chip.st-ok,.chip.closed{background:rgba(62,207,142,.14);color:var(--ok)}
  .chip.defer{background:rgba(152,160,179,.12);color:var(--muted)}
  .card-sec{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:6px 18px 16px;margin-bottom:14px}
  .issue{border-left:3px solid var(--crit);padding:8px 0 8px 14px;margin:12px 0;background:rgba(255,255,255,.02)}
  .issue.closed{border-left-color:var(--ok)}
  .issue.defer{border-left-color:var(--muted)}
  .issue h4{margin:0 0 4px;font-size:13px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
  .issue pre{white-space:pre-wrap;word-break:break-word;background:var(--panel2);
             padding:10px;border-radius:7px;font-size:12px;margin:8px 0 0;color:#c8cede}
  nav a{color:var(--accent);text-decoration:none;margin-right:14px;font-size:13px}
  footer{margin-top:40px;padding-top:16px;border-top:1px solid var(--line);color:var(--muted);font-size:12px}
</style>
</head>
<body>
<div class="wrap">
<header>
  <h1>持续质量闭环 · 测试结果报告</h1>
  <div class="sub">复分析互动教材 · 生成于 ${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC · 轮次 ${byRound.size ? esc([...byRound.keys()].join(', ')) : '—'}</div>
  <nav style="margin-top:12px">
    ${[...byRound.keys()].map(r => `<a href="#round-${esc(r)}">round-${esc(r)}</a>`).join('')}
    <a href="#defects">缺陷池</a>
    <a href="#unresolved">无法处理台账</a>
  </nav>
</header>

<div class="cards">
  <div class="card"><div class="k">已执行轮次</div><div class="v">${totals.rounds}</div></div>
  <div class="card"><div class="k">执行脚本</div><div class="v">${totals.scripts}</div></div>
  <div class="card"><div class="k">通过断言</div><div class="v good">${totals.passed}</div></div>
  <div class="card"><div class="k">失败断言</div><div class="v ${totals.failed ? 'bad' : ''}">${totals.failed}</div></div>
  <div class="card"><div class="k">红灯脚本</div><div class="v ${totals.redScripts ? 'bad' : 'good'}">${totals.redScripts}</div></div>
  <div class="card"><div class="k">未解决缺陷</div><div class="v ${openDefects.length ? 'bad' : 'good'}">${openDefects.length}</div></div>
  <div class="card"><div class="k">无法处理</div><div class="v warn">${openUnresolved.length}</div></div>
  <div class="card"><div class="k">累计耗时</div><div class="v">${(totals.durationMs / 1000).toFixed(0)}s</div></div>
</div>

${[...byRound.entries()].map(([r, l]) => roundSection(r, l)).join('\n')}

<section class="card-sec" id="defects">
  <h2>缺陷池 <span class="round-sum">${defects.length} 条（未解决 ${openDefects.length}）</span></h2>
  ${defects.length ? defects.map(d => `
  <div class="issue ${d.status === 'CLOSED' ? 'closed' : ''}">
    <h4>${levelChip(d.level)} <span class="mono">${esc(d.id)}</span> ${esc(d.title)} ${statusChip(d.status)}</h4>
    <div class="muted">泳道 ${esc(d.lane)}${d.evidence ? ` · 证据 <span class="mono">${esc(d.evidence)}</span>` : ''}</div>
    <pre>${esc(d.body)}</pre>
  </div>`).join('') : '<div class="muted">暂无缺陷条目。</div>'}
</section>

<section class="card-sec" id="unresolved">
  <h2>无法处理问题台账 <span class="round-sum">${unresolved.length} 条（累计不清零）</span></h2>
  ${unresolved.length ? unresolved.map(u => `
  <div class="issue defer">
    <h4>${levelChip(u.level)} <span class="mono">${esc(u.id)}</span> ${esc(u.title)} ${statusChip(u.status)}</h4>
    ${u.reason ? `<div class="muted">${esc(u.reason)}</div>` : ''}
    <pre>${esc(u.body)}</pre>
  </div>`).join('') : '<div class="muted">暂无无法处理条目。</div>'}
</section>

<section class="card-sec">
  <h2>台账索引</h2>
  <pre>${esc(indexMd.slice(0, 4000))}</pre>
</section>

<footer>
  本报告由 <span class="mono">tools/qa/build-report.mjs</span> 自动生成，单文件零外部依赖。
  台账事实源：<span class="mono">.codeartsdoer/specs/continuous_qa/ledger/</span>
</footer>
</div>
</body>
</html>`;

fs.mkdirSync(path.dirname(args.out), { recursive: true });
fs.writeFileSync(args.out, html, 'utf8');
console.log(`[build-report] 已生成 ${args.out}`);
console.log(`[build-report] 轮次 ${totals.rounds} · 脚本 ${totals.scripts} · 通过 ${totals.passed} · 失败 ${totals.failed} · 缺陷 ${defects.length} · 无法处理 ${unresolved.length}`);

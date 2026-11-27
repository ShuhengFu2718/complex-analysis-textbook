/* qa-e2e-view-forbidden-sensitivity.mjs —— e2e：接口级通用断言的**灵敏度**验证（★ E-01）
 *
 * 背景（round-03 新增测试点）：
 *   round-02 在本泳道建成了「接口级通用断言」这一核心资产
 *   （tools/qa/lanes/e2e/qa-e2e-view-forbidden.mjs）：
 *     · 从被测服务端源码**自动发现**全部 /api/view/* 路由；
 *     · 对每个路由扫**全部**响应（四个面）；
 *     · 新增路由自动纳入；
 *     · 脚本未为某路由准备「活体样本」时**直接判 FAIL**（逼脚本跟进）。
 *   但**「这道门会不会响」从未被验证过** —— round-02 只证明了它对存量违规会报红
 *   （20 类命中），没有证明「人为注入一条新违规 ⇒ 它一定报红」。
 *   一道**永远不会响**的门（恒绿）同样能给出「零内部标识」的漂亮结论，
 *   这与 round-01 揭穿的 verify-purity「假绿」是同一类风险。
 *
 * 本脚本的做法（**注入式灵敏度测试**，不修改产品、不启停被测服务）：
 *   ① 起一个**本地反向代理**（仅监听 127.0.0.1 的临时端口），把请求转发给被测服务；
 *   ② 在代理上**故意注入**一条内部术语（如 `ch07-e2e-probe-u01`）到某个视图接口的响应里；
 *   ③ 以**子进程**方式运行 round-02 的门禁脚本本身（C5_BASE_URL 指向代理），
 *      比较「未注入」与「已注入」两次的判定结果：
 *        · 已注入 ⇒ 门禁必须**报红**且点名注入的串（灵敏度成立）；
 *        · 未注入 ⇒ 门禁**不得**出现该串（检测是特异的，不是无差别乱报）。
 *   ④ 再验证「**新增路由自动纳入 + 未备活体样本即 FAIL**」：
 *      给服务端源码的**副本**追加一条新的 /api/view/* POST 路由（副本，不动被测服务），
 *      门禁必须自动发现它并因「脚本未为它准备活体样本」而判 FAIL。
 *
 * 口径说明（重要）：
 *   · 门禁在**真实产品**上本来就可能因存量违规而红（round-02 已登记 QA-02-e2e-001，
 *     属 U-011/U-014 口径问题）⇒ 本脚本**不断言**「未注入时门禁全绿」，
 *     只断言**增量**：注入后必须出现「点名注入串」的失败断言，且未注入时不得出现。
 *   · 被测服务端源码**只读**：改的是工位内的**副本**（scratch 目录），产品文件零改动。
 *
 * 只测不改：内容根只读；不启停被测服务；产品文件零改动。
 * 运行：node qa-e2e-view-forbidden-sensitivity.mjs（基址取 C5_BASE_URL）
 * 退出码：0 = 全通过；1 = 有失败
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { waitHealthy } from './qa-e2e-lib.mjs';

const A = makeAsserter();
console.log(`[qa-e2e-view-forbidden-sensitivity] 端点：${BASE}｜仓库：${REPO}`);

if (!await waitHealthy(30000)) {
  A.ok('服务就绪（/api/health 200）', false, '服务未就绪');
  A.finish();
}

/* ================================================================
 * 1. 定位被测的「门禁脚本」本体（round-02 建成的核心资产）
 * ================================================================ */
const GATE_NAME = 'qa-e2e-view-forbidden.mjs';
const gateCandidates = [
  path.join(LANE_ROOT, 'tests', GATE_NAME),
  path.join(REPO, 'tools', 'qa', 'lanes', 'e2e', GATE_NAME)
];
const gatePath = gateCandidates.find(p => fs.existsSync(p));
A.ok('门禁脚本本体可读（round-02 建成的接口级通用断言）', !!gatePath, gatePath || gateCandidates.join(' | '));

const serverSrc = path.join(LANE_ROOT, 'server', 'index.js');
A.ok('被测服务端源码可读（路由发现的依据）', fs.existsSync(serverSrc), serverSrc);

/* ================================================================
 * 2. 反向代理：转发到被测服务，并可**故意注入**一条内部术语
 * ================================================================ */
const POISON_PATH = '/api/view/learnentry';      /* 一个小而稳定的 JSON 视图接口 */
const POISON = 'ch07-e2e-probe-u01';              /* 注入串：命中面A/面C/面D，且不会被白名单豁免 */

let poisonEnabled = false;
const upstreamBase = BASE;

const proxy = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  try {
    const headers = { cookie: req.headers.cookie || '' };
    if (body) headers['content-type'] = req.headers['content-type'] || 'application/json';
    const up = await fetch(upstreamBase + req.url, {
      method: req.method,
      headers,
      body: (req.method === 'GET' || req.method === 'HEAD') ? undefined : body
    });
    let text = await up.text();
    if (poisonEnabled && req.url === POISON_PATH) {
      /* 在 JSON 末尾注入一个字段（保持合法 JSON，模拟服务端多下发了内部标识） */
      const stripped = text.replace(/\s*$/, '');
      text = /^\s*\{/.test(stripped)
        ? stripped.replace(/\}$/, `,"__e2e_probe__":"${POISON}"}`)
        : stripped;
    }
    const ct = up.headers.get('content-type') || 'application/json';
    res.writeHead(up.status, { 'content-type': ct, 'content-length': Buffer.byteLength(text) });
    res.end(text);
  } catch (e) {
    res.writeHead(502, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'proxy upstream failed: ' + String(e.message || e) }));
  }
});

await new Promise((resolve, reject) => {
  proxy.once('error', reject);
  proxy.listen(0, '127.0.0.1', resolve);
});
const proxyUrl = `http://127.0.0.1:${proxy.address().port}`;
console.log(`  代理端口：${proxyUrl}`);

/* 代理自身的健康检查（转发链可用） */
{
  const r = await fetch(proxyUrl + '/api/health');
  A.ok('注入代理转发链可用（/api/health 200）', r.status === 200, `status=${r.status}`);
}

/* ================================================================
 * 3. 运行门禁脚本（**异步子进程** —— 同步 spawnSync 会阻塞父进程事件循环，
 *    导致同进程的代理无法服务子进程 ⇒ 死锁）
 * ================================================================ */
const scratchRoot = path.join(EVIDENCE_DIR, '_sensitivity_scratch');
fs.rmSync(scratchRoot, { recursive: true, force: true });
fs.mkdirSync(scratchRoot, { recursive: true });

/** 造一个「服务端源码副本」的工位根：门禁的路由发现只读 LANE_ROOT/server/index.js */
function makeLaneCopy(tag, mutate) {
  const root = path.join(scratchRoot, tag);
  fs.mkdirSync(path.join(root, 'server'), { recursive: true });
  let src = fs.readFileSync(serverSrc, 'utf8');
  if (mutate) src = mutate(src);
  fs.writeFileSync(path.join(root, 'server', 'index.js'), src, 'utf8');
  return root;
}

function runGate(tag, { laneRoot, poison }) {
  poisonEnabled = poison;
  const evidenceDir = path.join(scratchRoot, tag, 'evidence');
  fs.mkdirSync(evidenceDir, { recursive: true });
  const env = {
    ...process.env,
    C5_BASE_URL: proxyUrl,
    C5_LANE_ROOT: laneRoot,
    C5_EVIDENCE_DIR: evidenceDir,
    C5_REPO_ROOT: REPO,
    C5_CONTENT_DIR: CONTENT,
    C5_ROUND: process.env.C5_ROUND || '03',
    C5_LANE: process.env.C5_LANE || 'e2e'
  };
  return new Promise((resolve) => {
    const t0 = Date.now();
    const child = spawn(process.execPath, [gatePath], { env, cwd: LANE_ROOT });
    let stdout = '', stderr = '';
    child.stdout.on('data', d => { stdout += d; });
    child.stderr.on('data', d => { stderr += d; });
    const timer = setTimeout(() => { try { child.kill(); } catch { /* ignore */ } }, 600000);
    child.on('close', (code) => {
      clearTimeout(timer);
      const out = `${stdout}\n${stderr}`;
      const m = /(\d+)\s+passed,\s*(\d+)\s+failed/.exec(out);
      const failLines = out.split(/\r?\n/).filter(l => /^FAIL\s/.test(l.trim()));
      const passLines = out.split(/\r?\n/).filter(l => /^PASS\s/.test(l.trim()));
      resolve({
        tag, exitCode: code, ms: Date.now() - t0,
        passed: m ? +m[1] : null, failed: m ? +m[2] : null,
        failLines, passLines, out,
        poisonNamed: out.includes(POISON),
        stdout, stderr
      });
    });
  });
}

const results = [];

/* ---- 场景 A1：未注入（基线） ---- */
const cleanLane = makeLaneCopy('lane_clean', null);
const rBase = await runGate('base', { laneRoot: cleanLane, poison: false });
results.push(rBase);
console.log(`  [base]  exit=${rBase.exitCode} passed=${rBase.passed} failed=${rBase.failed} 注入串被点名=${rBase.poisonNamed}`);

/* ---- 场景 A2：注入违规（灵敏度） ---- */
const rPoison = await runGate('poison', { laneRoot: cleanLane, poison: true });
results.push(rPoison);
console.log(`  [poison] exit=${rPoison.exitCode} passed=${rPoison.passed} failed=${rPoison.failed} 注入串被点名=${rPoison.poisonNamed}`);

A.ok('灵敏度：基线运行（未注入）不得点名注入串',
  !rBase.poisonNamed, rBase.poisonNamed ? '基线也点名了注入串（检测不特异）' : '未点名');
A.ok('灵敏度：注入违规后门禁必须报红（点名注入串）',
  rPoison.poisonNamed, rPoison.poisonNamed
    ? `已点名（失败断言 ${rPoison.failed} 条）`
    : `注入串 ${POISON} 未出现在门禁输出中（门禁对该违规不敏感）`);
A.ok('灵敏度：注入后失败断言数严格多于基线（增量可观测）',
  rBase.failed !== null && rPoison.failed !== null && rPoison.failed > rBase.failed,
  `base=${rBase.failed} poison=${rPoison.failed}`);
A.ok('灵敏度：注入后门禁退出码非 0（红）',
  rPoison.exitCode !== 0, `exit=${rPoison.exitCode}`);
{
  const named = rPoison.failLines.filter(l => l.includes(POISON));
  A.ok('灵敏度：报红断言须点名注入的具体串（可定位）',
    named.length > 0, named.length ? named[0].slice(0, 200) : '无点名断言');
}

/* ---- 场景 B：服务端源码副本新增一条 /api/view/* 路由 ---- */
const NEW_ROUTE = '/api/view/__e2e_probe_new_write__';
const newRouteLane = makeLaneCopy('lane_newroute', (src) =>
  src + `\n/* 注入：新注册的视图写路由（仅存在于工位内的源码副本） */\napp.post('${NEW_ROUTE}', (req, res) => res.json({ ok: true }));\n`
);
A.ok('新增路由已写入服务端源码副本（产品源码零改动）',
  fs.readFileSync(path.join(newRouteLane, 'server', 'index.js'), 'utf8').includes(NEW_ROUTE),
  newRouteLane);
{
  const repoServer = path.join(REPO, 'Channal_5_Windows', 'server', 'index.js');
  A.ok('产品服务端源码未被本脚本改动（新增路由只存在于副本）',
    !fs.readFileSync(repoServer, 'utf8').includes(NEW_ROUTE), repoServer);
}
const rNew = await runGate('newroute', { laneRoot: newRouteLane, poison: false });
results.push(rNew);
console.log(`  [newroute] exit=${rNew.exitCode} passed=${rNew.passed} failed=${rNew.failed}`);
{
  const discovered = rNew.out.includes(NEW_ROUTE);
  A.ok('新增路由自动纳入：门禁必须发现源码里新注册的视图路由', discovered,
    discovered ? '已发现' : '未发现（路由自动发现机制失效）');
  const noSample = rNew.failLines.filter(l => l.includes('活体样本'));
  A.ok('未备活体样本即 FAIL：门禁必须因未准备样本而判红',
    noSample.length > 0, noSample.length ? noSample[0].slice(0, 200) : '未出现该失败断言');
  A.ok('新增路由场景下门禁退出码非 0（红）', rNew.exitCode !== 0, `exit=${rNew.exitCode}`);
}

/* ================================================================
 * 4. 证据
 * ================================================================ */
proxy.close();
const evidence = dumpEvidence('qa-e2e-view-forbidden-sensitivity.json', {
  gateScript: gatePath,
  gateAsset: 'round-02 建立的接口级通用断言（qa-e2e-view-forbidden.mjs）',
  proxyUrl: '127.0.0.1:<临时端口>（已关闭）',
  poison: { path: POISON_PATH, value: POISON },
  runs: results.map(r => ({
    tag: r.tag, exitCode: r.exitCode, ms: r.ms, passed: r.passed, failed: r.failed,
    poisonNamed: r.poisonNamed,
    failLines: r.failLines.slice(0, 80),
    passLines: r.passLines.slice(0, 30),
    stdoutHead: r.stdout.slice(0, 2000),
    stderrHead: r.stderr.slice(0, 2000)
  }))
});
console.log(`\n证据：${evidence}`);
A.finish();

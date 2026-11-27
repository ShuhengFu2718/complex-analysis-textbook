// cookie 身份与数据隔离验证（Node 原生 fetch，手动管理 Cookie 头）
// 基址可由 C5_BASE_URL 覆盖：并行泳道回归时各自指向隔离端口（默认仍为 5175）
const base = process.env.C5_BASE_URL || 'http://localhost:5175';
let cookie = '';

async function req(method, path, body) {
  const r = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const sc = r.headers.get('set-cookie');
  if (sc) cookie = sc.split(';')[0];
  return { status: r.status, data: await r.json() };
}

const assert = (name, cond) => console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`);

// 1) 首访种 cookie，复访身份一致
const me1 = await req('GET', '/api/me');
assert('首访返回 learnerId 并 Set-Cookie', typeof me1.data.learnerId === 'string' && cookie.startsWith('learner='));
const me2 = await req('GET', '/api/me');
assert('复访（带 cookie）身份一致', me2.data.learnerId === me1.data.learnerId);

// 2) 学习者 A 写进度 → A 可见、B（新 cookie）不可见
await req('POST', '/api/progress', { stepId: 'ch03-goursat-rect-04', done: true });
const pa = await req('GET', '/api/progress');
assert('A 的进度包含所写 step', !!pa.data['ch03-goursat-rect-04']?.done);
cookie = ''; // 丢弃 cookie → 新学习者 B
const pb = await req('GET', '/api/progress');
assert('B（新 cookie）进度为空', Object.keys(pb.data).length === 0);
const meB = await req('GET', '/api/me');
assert('B 的身份不同于 A', meB.data.learnerId !== me1.data.learnerId);

// 3) 笔记隔离
await req('POST', '/api/notes', { stepId: 'ch03-goursat-rect-04', text: '中文链路验证 ✓——A 的笔记' });
const na = await req('GET', '/api/notes');
const nA_before = na.data.length;
cookie = '';
const nb = await req('GET', '/api/notes');
assert("B 看不到 A 的笔记", nb.data.length === 0 || !nb.data.some(n => n.text.includes('A 的笔记')));
console.log(`  (A 笔记 ${nA_before} 条, B 笔记 ${nb.data.length} 条)`);

// 4) 讨论区共享 + author 带 learner 短标识
cookie = '';
await req('POST', '/api/discussions', { chapterKey: 'ch03', text: '共享讨论区测试' });
const d = await req('GET', '/api/discussions?chapterKey=ch03');
assert('讨论区共享且 author 带学习者标识', d.data.some(x => x.author.startsWith('学生-')));
console.log('ALL COOKIE CHECKS DONE');
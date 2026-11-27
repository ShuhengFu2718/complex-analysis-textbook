/* identity.js —— 身份中间件双分支（业务路由仅消费 req.learnerId，零感知发行版）
   web = cookie（v1.1 行为逐字节不变）；local = 本地学习者标识文件（免 cookie、重启/换浏览器身份不变） */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR } from './config.js';

const LOCAL_FILE = path.join(DATA_DIR, 'local-learner.json');
const UUID_RE = /^[a-f0-9-]{36}$/;

function parseCookies(header = '') {
  const out = {};
  header.split(';').forEach(p => {
    const i = p.indexOf('=');
    if (i > 0) {
      const raw = p.slice(i + 1).trim();
      // 畸形百分号编码（learner=% / %zz）会让 decodeURIComponent 抛 URIError，一个请求头即可让全部 API 500（QA-05-api-001）。
      // 解不开就原样保留：非法值过不了 UUID 校验，走下方「重新签发学习者」分支。
      let v = raw;
      try { v = decodeURIComponent(raw); } catch { /* keep raw */ }
      out[p.slice(0, i).trim()] = v;
    }
  });
  return out;
}

/* 本地学习者标识：文件存在且 UUID 合法 → 复用；缺失 → 生成；损坏 → 改名 *.corrupt-<ts> 保留待人工恢复 + 新标识（原分桶文件保留） */
function readOrCreateLocalLearner() {
  try {
    const id = JSON.parse(fs.readFileSync(LOCAL_FILE, 'utf8')).learnerId;
    if (UUID_RE.test(id)) return id;
    throw new Error('invalid uuid');
  } catch (e) {
    try {
      if (fs.existsSync(LOCAL_FILE)) fs.renameSync(LOCAL_FILE, `${LOCAL_FILE}.corrupt-${Date.now()}`);
    } catch { /* ignore */ }
    const id = crypto.randomUUID();
    fs.mkdirSync(path.dirname(LOCAL_FILE), { recursive: true });
    const tmp = LOCAL_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ learnerId: id }, null, 2), 'utf8');
    fs.renameSync(tmp, LOCAL_FILE);
    const corrupted = e.code !== 'ENOENT';
    console.log(`[identity] local-learner.json ${corrupted ? '损坏（已改名保留）' : '缺失'} -> 新学习者 ${id.slice(0, 4)}`);
    return id;
  }
}

export function createIdentityMiddleware(identity) {
  if (identity === 'local-file') {
    let localId = null;
    return (req, res, next) => {
      if (!localId) localId = readOrCreateLocalLearner();
      req.learnerId = localId;
      next();
    };
  }
  /* cookie 分支（默认 web）：与 v1.1 行为逐字节一致（verify-cookie.mjs 7 断言即回归锚点） */
  return (req, res, next) => {
    const cookies = parseCookies(req.headers.cookie);
    let id = cookies.learner;
    if (!id || !UUID_RE.test(id)) {
      id = crypto.randomUUID();
      res.setHeader('Set-Cookie', `learner=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000`);
    }
    req.learnerId = id;
    next();
  };
}
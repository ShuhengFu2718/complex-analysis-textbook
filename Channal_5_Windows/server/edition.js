/* edition.js —— 发行版配置加载与联动校验（双发行版唯一差异声明源；非法组合拒绝启动） */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FILE = path.join(__dirname, 'edition.json');

/* 联动校验矩阵：仅两个合法组合 */
const LEGAL = {
  web: { identity: 'cookie', dataManagement: false },
  local: { identity: 'local-file', dataManagement: true }
};

export function loadEdition() {
  let raw = null;
  try { raw = JSON.parse(fs.readFileSync(FILE, 'utf8')); }
  catch (e) { console.error(`[edition] edition.json 读取/解析失败：${e.message}；请检查文件（须为无 BOM 的 UTF-8 JSON）`); process.exit(1); }
  const { edition, identity, dataManagement, about } = raw || {};
  if (!['web', 'local'].includes(edition)) {
    console.error(`[edition] 配置错误：edition 必须为 web|local，当前为 ${JSON.stringify(edition)}`);
    process.exit(1);
  }
  const legal = LEGAL[edition];
  if (identity !== legal.identity || dataManagement !== legal.dataManagement) {
    console.error(`[edition] 配置错误：仅允许 (${legal.edition}, ${legal.identity}, ${legal.dataManagement}) 组合，当前为 (${edition}, ${identity}, ${dataManagement})`);
    process.exit(1);
  }
  return {
    edition,
    identity,
    dataManagement,
    about: {
      version: about?.version || '1.6.1',
      editionLabel: about?.editionLabel || (edition === 'local' ? '本地版' : '网页版'),
      dataLocations: about?.dataLocations || (edition === 'local'
        ? ['server/data/learners/<id>.json（本机分桶文件）']
        : ['server/data/learners/<cookie id>.json（服务端分桶文件）']),
      purgeNote: about?.purgeNote || null
    }
  };
}
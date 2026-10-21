/* config.js —— 运行期路径解析的单一实现
 *
 * 三类路径集中解析，供各业务模块导入，避免多处重复拼接：
 *   ① 数据根 DATA_DIR：C5_DATA_DIR 覆盖，默认 server/data（自检隔离与测试用）
 *   ② 内容根 CONTENT_DIR：按候选顺序探测，见 resolveContentDir
 *   ③ 前端产物 WEB_DIST：server/../web/dist（仓库与发行版两种布局一致）
 *
 * 约束：本模块不导入任何业务模块（避免循环依赖）；只读环境变量与文件系统，不写任何文件。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/* ---------------- ① 数据根 ---------------- */

/** 数据根：环境变量优先，否则为 server/data。仅改变根位置，不改变目录内结构。 */
export const DATA_DIR = process.env.C5_DATA_DIR
  ? path.resolve(process.env.C5_DATA_DIR)
  : path.resolve(__dirname, 'data');

/* ---------------- ② 内容根 ---------------- */

/** 内容根判定：必须含教材正文目录，避免误命中同名空目录。 */
function isContentRoot(dir) {
  try {
    return fs.existsSync(path.join(dir, '01_教材正文'));
  } catch {
    return false;
  }
}

/**
 * 内容根候选顺序：
 *   1. C5_CONTENT_DIR（显式覆盖，最高优先）
 *   2. ../Channal_3_Content（发行版布局：Channel5-Local/server → Channel5-Local/Channal_3_Content）
 *   3. ../../Channal_3_Content（仓库布局：Channal_5_Windows/server → 仓库根 Channal_3_Content）
 */
function resolveContentDir() {
  const candidates = [];
  if (process.env.C5_CONTENT_DIR) candidates.push(path.resolve(process.env.C5_CONTENT_DIR));
  candidates.push(path.resolve(__dirname, '../Channal_3_Content'));
  candidates.push(path.resolve(__dirname, '../../Channal_3_Content'));
  for (const candidate of candidates) {
    if (isContentRoot(candidate)) return candidate;
  }
  return null;
}

/** 内容根；为 null 表示三类候选均失效（启动时应给出明确提示并退出）。 */
export const CONTENT_DIR = resolveContentDir();

/** 内容根是否解析成功。 */
export const CONTENT_MISSING = CONTENT_DIR === null;

/* ---------------- ③ 前端产物 ---------------- */

export const WEB_DIST = path.resolve(__dirname, '../web/dist');

/* ---------------- 内容子目录（供业务模块直接取用） ---------------- */

/** 内容子目录；内容根缺失时返回 null，调用方需自行判定。 */
export function contentSub(...segments) {
  if (!CONTENT_DIR) return null;
  return path.join(CONTENT_DIR, ...segments);
}

export const PROOF_IR_DIR = contentSub('03_步骤元数据', 'proof-ir');
export const QUIZ_BANK_DIR = contentSub('03_步骤元数据', 'quiz-bank');
export const LOGIC_BANK_DIR = contentSub('03_步骤元数据', 'logic-bank');
export const CHAPTER_PLAN_DIR = contentSub('03_步骤元数据', 'chapter-tasks');
export const TEXTBOOK_DIR = contentSub('01_教材正文');
export const LAKE_DIR = contentSub('02_形式化实现');
export const VIZ_DIR = contentSub('06_可视化');
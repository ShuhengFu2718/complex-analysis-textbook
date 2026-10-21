/* v15-constants.js —— v1.5 量化口径集中登记表的服务端读取入口
 *
 * 依 tasks.md §0.2：涉及数量 / 规模 / 阈值 / 取值域 / 时限的口径不在代码中写死，
 * 而集中登记于 Channal_5_Windows/v15-registry.json（唯一事实源），开发过程中裁定。
 * 本模块只负责加载该登记表，供服务端（路径段完成判据、可视化质量门、逻辑判分等）消费。
 * 登记内容属工程侧信息，不得进入学习者视图。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REGISTRY_PATH = path.resolve(__dirname, '../v15-registry.json');

function loadRegistry() {
  try {
    return JSON.parse(fs.readFileSync(REGISTRY_PATH, 'utf8'));
  } catch {
    return {};
  }
}

export const V15 = loadRegistry();
export const V15_REGISTRY_PATH = REGISTRY_PATH;
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');   // server → Channal_5_Windows → 仓库根
const dir = path.join(REPO, 'Channal_3_Content', '03_步骤元数据', 'quiz-bank');
for (const n of ['Ch01','Ch02','Ch04','Ch05','Ch06']) {
  const f = `${dir}\\${n}.yaml`;
  try {
    const d = yaml.load(fs.readFileSync(f, 'utf8'), { schema: yaml.DEFAULT_SCHEMA });
    console.log(`${n}: OK steps=${d.steps?.length} chapter_key=${d.chapter_key}`);
  } catch (e) {
    console.log(`${n}: PARSE FAIL -> ${e.message.split('\n').slice(0,6).join(' | ')}`);
  }
}

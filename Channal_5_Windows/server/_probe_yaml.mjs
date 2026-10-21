import fs from 'node:fs';
import yaml from 'js-yaml';
const dir = String.raw`C:\Users\fushu\Documents\Physical Mathematics with Lean\Channal_3_Content\03_步骤元数据\quiz-bank`;
for (const n of ['Ch01','Ch02','Ch04','Ch05','Ch06']) {
  const f = `${dir}\\${n}.yaml`;
  try {
    const d = yaml.load(fs.readFileSync(f, 'utf8'), { schema: yaml.DEFAULT_SCHEMA });
    console.log(`${n}: OK steps=${d.steps?.length} chapter_key=${d.chapter_key}`);
  } catch (e) {
    console.log(`${n}: PARSE FAIL -> ${e.message.split('\n').slice(0,6).join(' | ')}`);
  }
}

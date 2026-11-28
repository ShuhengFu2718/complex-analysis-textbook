import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
const isStr = v => typeof v === 'string' && v.trim() !== '';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');   // server → Channal_5_Windows → 仓库根
const dir = path.join(REPO, 'Channal_3_Content', '03_步骤元数据', 'proof-ir');
let total = 0;
for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.yaml')).sort()) {
  const doc = yaml.load(fs.readFileSync(path.join(dir, f), 'utf8'));
  const key = doc.chapter_key
    || (isStr(doc.namespace) ? String(doc.namespace).toLowerCase() : f.replace(/\.yaml$/, '').toLowerCase());
  const steps = [];
  for (const t of doc.theorems || []) for (const s of t.steps || []) steps.push(s.id);
  total += steps.length;
  console.log(`${f} -> key=${key} steps=${steps.length}`);
}
console.log('TOTAL steps =', total);

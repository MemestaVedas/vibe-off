import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';

const root = process.argv[2];
const files = [];
function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) walk(p);
    else if (entry.endsWith('.md')) files.push(p);
  }
}
walk(root);

let bad = 0;
for (const file of files) {
  const text = readFileSync(file, 'utf8');
  for (const m of text.matchAll(/\]\(([^)#][^)]*)\)/g)) {
    const target = m[1].split('#')[0];
    if (!target || /^https?:/.test(target)) continue;
    const abs = resolve(dirname(file), target);
    if (!existsSync(abs)) {
      bad++;
      console.log(`BROKEN ${relative(root, file)} -> ${target}`);
    }
  }
}
console.log(`files=${files.length} broken=${bad}`);

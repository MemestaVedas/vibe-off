// Checks the specs folder: relative links resolve, and the size budget in
// specs/README.md ("Keep it small") holds. Usage: node scripts/check-spec-links.mjs specs
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve, relative, sep } from 'node:path';

const root = process.argv[2] ?? 'specs';
const CAPS = { file: 100, adr: 30, tasklist: 220, total: 2500 };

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
let total = 0;
for (const file of files) {
  const rel = relative(root, file).split(sep).join('/');
  const text = readFileSync(file, 'utf8');
  const lines = text.split(/\r?\n/).length - (text.endsWith('\n') ? 1 : 0);
  total += lines;

  const isAdr = /^decisions\/\d{4}-/.test(rel);
  const cap =
    rel === 'TASKLIST.md' ? CAPS.tasklist : isAdr ? CAPS.adr : CAPS.file;
  if (lines > cap) {
    bad++;
    console.log(`TOO LONG ${rel}: ${lines} lines, cap ${cap}`);
  }

  for (const m of text.matchAll(/\]\(([^)#][^)]*)\)/g)) {
    const target = m[1].split('#')[0];
    if (!target || /^https?:/.test(target)) continue;
    if (!existsSync(resolve(dirname(file), target))) {
      bad++;
      console.log(`BROKEN ${rel} -> ${target}`);
    }
  }
}
if (total > CAPS.total) {
  bad++;
  console.log(`TOTAL TOO LONG: ${total} lines, cap ${CAPS.total}`);
}
console.log(
  `files=${files.length} lines=${total}/${CAPS.total} problems=${bad}`,
);
process.exit(bad ? 1 : 0);

// d64cmp.mjs a.d64 b.d64 -- same directory (names, types, order) and the same bytes in every file?
import { readFileSync } from 'fs';
await import('../vendor/lest/src/d64lib.js');
const [a, b] = process.argv.slice(2).map(p => new D64(new Uint8Array(readFileSync(p))));
const dir = d => d.getDirectory();
const da = dir(a), db = dir(b);
console.log(`directory: ${da.length} vs ${db.length} entries`);
let bad = 0;
const n = Math.max(da.length, db.length);
for (let i = 0; i < n; i++) {
  const x = da[i], y = db[i];
  if (!x || !y) { console.log(`  entry ${i}: ${x?.name ?? '-'} vs ${y?.name ?? '-'}`); bad++; continue; }
  const fa = a.readFile(x.fileName), fb = b.readFile(y.fileName);
  const same = x.fileName === y.fileName && fa.length === fb.length && fa.every((v, k) => v === fb[k]);
  console.log(`  ${String(i).padStart(2)} ${x.fileName.padEnd(16)} ${String(fa.length).padStart(6)} bytes  ${same ? 'identical' : `DIFFERS (${y.fileName}, ${fb.length} bytes)`}`);
  if (!same) bad++;
}
console.log(bad ? `${bad} difference(s)` : 'every file is byte-identical');
process.exit(bad ? 1 : 0);

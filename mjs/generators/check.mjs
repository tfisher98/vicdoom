// check.mjs -- every generator against the ORIGINAL program's table (golden.json: the LUTS file `sluts` of the cc65 build, and HILUTS read out of x128 after the original's
// own run-time _generateMulTab). node mjs/generators/check.mjs
import { readFileSync } from 'fs';
import * as math from './math.mjs';
const golden = JSON.parse(readFileSync(new URL('./golden.json', import.meta.url), 'utf8'));
let bad = 0;
for (const [name, want] of Object.entries(golden)) {
  const got = math[name]().map(v => (name === 'sintab' ? v : v & 255));
  const w = name === 'sintab' ? want : want;
  const diff = got.map((v, i) => (v !== w[i] ? i : -1)).filter(i => i >= 0);
  console.log(`  ${name.padEnd(10)} ${String(got.length).padStart(4)} values  ${diff.length ? `${diff.length} DIFFER, first at ${diff[0]} (${got[diff[0]]} vs ${w[diff[0]]})` : 'equal to the original'}`);
  if (diff.length || got.length !== w.length) bad++;
}
console.log(bad ? `${bad} generator(s) differ` : 'all generators equal the original tables');
process.exit(bad ? 1 : 0);

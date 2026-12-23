// overlay-estimate.mjs -- how much BSS would overlaying the static frames of non-nested functions save?
// A function's frame = its static locals (_<fn>_L<hex>) and its argument cells (_<fn>_args). Functions that can be active at the same time (one reaches the other in the call graph) need
// separate frames; the others can share memory. Frames are laid out like a stack: base(F) = max over the functions that reach F of base + size.
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
const MJS = join(dirname(fileURLToPath(import.meta.url)), '..');
const survey = JSON.parse(readFileSync(join(MJS, 'build/survey.json'), 'utf8'));
const names = survey.map(f => f.name).sort((a, b) => b.length - a.length);
const size = new Map(); let total = 0, other = 0;
const mods = [...new Set(survey.map(f => f.mod))];
for (const mod of mods) {
  const L = readFileSync(join(MJS, 'asm', mod + '.asm'), 'latin1').split(/\r?\n/);
  let seg = '', lab = null;
  for (const l of L) {
    const sm = /^!segment\s+(\w+)/.exec(l); if (sm) { seg = sm[1]; continue; }
    const lm = /^([A-Za-z_]\w*):/.exec(l); if (lm) { lab = lm[1]; continue; }
    const fm = /^\s+!(?:fill|res)\s+(\d+)/.exec(l);
    if (fm && seg === 'BSS' && lab) {
      const n = +fm[1]; total += n;
      const fn = names.find(f => lab.startsWith(f + '_L') || lab === f + '_args');
      if (fn) size.set(fn, (size.get(fn) ?? 0) + n); else other += n;
      lab = null;
    }
  }
}
const calls = new Map(survey.map(f => [f.name, f.calls]));
const base = new Map(), order = [];
const seen = new Set(); const visit = n => { if (seen.has(n)) return; seen.add(n); for (const c of calls.get(n) ?? []) if (calls.has(c)) visit(c); order.push(n); };
for (const f of survey) visit(f.name);
order.reverse();                                                // callers first
for (const n of order) base.set(n, 0);
for (const n of order) for (const c of calls.get(n) ?? []) if (calls.has(c)) base.set(c, Math.max(base.get(c), base.get(n) + (size.get(n) ?? 0)));
let top = 0; for (const [n, s] of size) top = Math.max(top, base.get(n) + s);
const framed = [...size.values()].reduce((a, b) => a + b, 0);
console.log(`BSS ${total} bytes: ${framed} in function frames (${size.size} functions), ${other} other (globals, tables)`);
console.log(`overlaid, the frames need ${top} bytes: saves ${framed - top} bytes`);
const deepest = [...size].map(([n, s]) => [n, base.get(n) + s]).sort((a, b) => b[1] - a[1]).slice(0, 3);
console.log('deepest chain ends at: ' + deepest.map(([n, v]) => `${n} (${v})`).join(', '));

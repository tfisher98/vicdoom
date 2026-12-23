// hotlines.mjs [n] [filter] -- the hottest source lines of the last profile run (build/profile-pc.json + build/img/lines.json): cycles per game-loop iteration per asm line,
// summed over the instructions each line produced. With a filter (a regex on the text of the "module:line" or the instruction) only those.
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
const MJS = join(dirname(fileURLToPath(import.meta.url)), '..');
const pc = JSON.parse(readFileSync(join(MJS, 'build/profile-pc.json'), 'utf8'));
const lines = JSON.parse(readFileSync(join(MJS, 'build/img/lines.json'), 'utf8'));
const byAt = new Map(lines.map(l => [l[0], l]));
const rows = new Map();
for (const [a, c] of pc.pc) { const l = byAt.get(a); if (!l) continue; const k = l[2]; const r = rows.get(k) ?? rows.set(k, { where: k, cyc: 0, text: l[3] }).get(k); r.cyc += c; }
const n = +(process.argv[2] ?? 40), flt = process.argv[3] ? new RegExp(process.argv[3]) : null;
const all = [...rows.values()].filter(r => !flt || flt.test(r.where) || flt.test(r.text)).sort((a, b) => b.cyc - a.cyc);
const total = [...rows.values()].reduce((s, r) => s + r.cyc, 0);
console.log(`total ${Math.round(total)} cycles per iteration over ${rows.size} source lines`);
for (const r of all.slice(0, n)) console.log(String(Math.round(r.cyc)).padStart(7), (100 * r.cyc / total).toFixed(2).padStart(6) + '%', r.where.padEnd(24), r.text);

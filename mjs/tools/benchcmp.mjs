// benchcmp.mjs <old.json> <new.json> [check.json] -- per scene: cycles per frame of two bench runs (tools/bench.mjs), the difference, and (with the check file of the new run) the number of transparent object columns drawn
import { readFileSync } from 'fs';
const [a, b, c] = process.argv.slice(2), A = new Map(JSON.parse(readFileSync(a, 'utf8')).map(r => [r.name, r])), B = JSON.parse(readFileSync(b, 'utf8'));
const cols = c ? new Map(JSON.parse(readFileSync(c, 'utf8')).map(r => [r.name, r.columns])) : new Map();
const rows = B.filter(r => A.has(r.name)).map(r => ({ name: r.name, old: A.get(r.name).mean, now: r.mean, cols: cols.get(r.name) }));
console.log('scene       old        new       diff    %    object columns');
for (const r of rows) console.log(r.name.padEnd(10), String(r.old).padStart(8), String(r.now).padStart(10), String(r.now - r.old).padStart(9), ((100 * (r.now - r.old)) / r.old).toFixed(1).padStart(6) + '%', r.cols === undefined ? '' : String(r.cols).padStart(6));
const mean = f => rows.length ? Math.round(rows.reduce((s, r) => s + f(r), 0) / rows.length) : 0;
const grp = (name, p) => { const s = rows.filter(p); if (s.length) console.log(`${name}: ${s.length} scenes, old ${Math.round(s.reduce((t, r) => t + r.old, 0) / s.length)}, new ${Math.round(s.reduce((t, r) => t + r.now, 0) / s.length)}, mean diff ${Math.round(s.reduce((t, r) => t + r.now - r.old, 0) / s.length)}`); };
grp('all', () => true); grp('no fireball', r => !r.name.includes('+')); grp('with fireball', r => r.name.includes('+'));
if (cols.size) { grp('scenes with object columns', r => r.cols > 0); grp('scenes without object columns', r => r.cols === 0); }

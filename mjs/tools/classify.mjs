// classify.mjs -- which parts of the program may be moved, and what constrains the ones that may not. The input to declaring buffers.
//   node mjs/tools/classify.mjs [list]        needs mjs/build/img-base/vars.json (link.mjs natural). Writes mjs/build/classify.json and classify-segments.json.
//
// The analysis itself is the library's (mjs/vendor/lest/tools/layout/classify.mjs: refs, zero-page save sites, pointers, page assumptions -> FIXED / PAGE / ALIGN / MOVE).
// This file reads this program's modules, runs it and prints the tables.
// SEGMENTS: what the cfg pins. A segment that goes to a file loaded at a fixed address (sluts $0f00, lowcode $1140, stackcode $0100, textures $a000, hicode $ad00,
// map $ae00, music $b750, sounds $ba70) is FIXED by the disk; the main image's regions are fixed by the cc65 memory map, but only by the cfg text, so they are
// the layout engine's to re-declare. (MERGE=1 makes the first four load/run segments of the main image.)
import { readFileSync, readdirSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { parseCfg, classifyVariables, summarizeVariables } from '../vendor/lest/tools/layout/index.mjs';
const HERE = dirname(fileURLToPath(import.meta.url)), MJS = join(HERE, '..');
const vars = JSON.parse(readFileSync(join(MJS, 'build/img-base/vars.json'), 'utf8'));
const sources = [];
for (const d of ['', 'rt/']) for (const f of readdirSync(join(MJS, 'asm', d))) if (f.endsWith('.asm') && f !== '_equates.asm') sources.push({ name: (d + f).replace(/\.asm$/, ''), lines: readFileSync(join(MJS, 'asm', d, f), 'latin1').split(/\r?\n/) });
const rows = classifyVariables(vars, sources);
writeFileSync(join(MJS, 'build/classify.json'), JSON.stringify(rows));

console.log('VARIABLES                vars   bytes  unreferenced  zp-save sites');
for (const [k, v] of Object.entries(summarizeVariables(rows)).sort()) console.log(k.padEnd(22), String(v.n).padStart(5), String(v.bytes).padStart(7), String(v.unref).padStart(9), String(v.zps).padStart(12));

const cfg = parseCfg(join(MJS, '../doom_c128_cc65.cfg'));
const FILEFIXED = new Map(cfg.memory.filter(m => m.file && m.file !== '%O').map(m => [m.name, m]));
const seg = [];
const link = JSON.parse(readFileSync(join(MJS, 'build/img-base/segments.json'), 'utf8'));
console.log('\nSEGMENTS   size   region        placed by');
for (const s of cfg.segments) {
  const size = link[s.name] ?? 0; if (!size) continue;
  const mem = cfg.memory.find(m => m.name === s.load);
  const file = FILEFIXED.get(s.load);
  const how = file ? `FIXED: file "${file.file}" loads at $${mem.start.toString(16)}` : s.type === 'zp' ? 'zero page' : s.type === 'bss' ? 'BSS: free (not in the file)' : `main image, region ${mem.name} $${mem.start.toString(16)}: free to move`;
  seg.push({ name: s.name, size, region: s.load, how, align: s.align ?? 0 });
  console.log(s.name.padEnd(10), String(size).padStart(5), ' ', s.load.padEnd(12), how + (s.align ? `, align $${s.align.toString(16)}` : ''));
}
writeFileSync(join(MJS, 'build/classify-segments.json'), JSON.stringify(seg));
if (process.argv[2] === 'list') {
  console.log('\nname                         seg   verdict size  refs  zp-save  why');
  for (const r of rows.filter(r => r.seg !== 'ZP').sort((a, b) => b.size - a.size).slice(0, 70)) console.log(r.name.padEnd(28), r.seg.padEnd(5), r.verdict.padEnd(7), String(r.size).padStart(4), String(r.refs).padStart(5), String(r.zpsave).padStart(7), ' ', r.why);
}

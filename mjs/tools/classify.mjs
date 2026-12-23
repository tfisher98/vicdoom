// classify.mjs -- which parts of the program may be moved, and what constrains the ones that may not. The input to declaring buffers.
//   node mjs/tools/classify.mjs [list]        needs mjs/build/img/vars.json (link.mjs natural). Writes mjs/build/classify.json.
//
// VARIABLES (DATA, BSS, zero page): from how the code names each one
//   refs      instructions and data words that name it
//   zpsave    instructions that would be one byte shorter (and a cycle faster) in zero page: the promotion value
//   indexed   named with ,x / ,y / (name),y
//   lo, hi    how often #<name and #>name are taken (or < / > in a data word). A pair (equal counts) is a full pointer and relocates with the symbol.
//   plus      named with an offset name+k: a multi-byte object
//   FIXED     zero page: the kernal, the IRQ and cc65's runtime own those addresses (until the zero-page budget is rebuilt)
//   PAGE      only ONE half of its address is taken (#>name alone): code assumes something about its page. Keep the page until that code is rewritten.
//   ALIGN     indexed and >= 256 bytes: movable, but page-aligned saves a cycle per page crossing (a preference, not a constraint)
//   MOVE      a buffer the layout engine may place anywhere, with its declared size
// SEGMENTS: what the cfg pins. A segment that goes to a file loaded at a fixed address (sluts $0f00, lowcode $1140, stackcode $0100, textures $a000, hicode $ad00,
// map $ae00, music $b750, sounds $ba70) is FIXED by the disk; the main image's regions are fixed by the cc65 memory map, but only by the cfg text, so they are
// the layout engine's to re-declare.
import { readFileSync, readdirSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { parseCfg } from './cfg.mjs';
const HERE = dirname(fileURLToPath(import.meta.url)), MJS = join(HERE, '..');
const vars = JSON.parse(readFileSync(join(MJS, 'build/img/vars.json'), 'utf8'));
const byName = new Map(vars.map(v => [v.name, v]));
const info = new Map(vars.map(v => [v.name, { refs: 0, zpsave: 0, indexed: 0, lo: 0, hi: 0, plus: 0, mods: new Set() }]));
const ZPFORM = /^(adc|and|asl|bit|cmp|cpx|cpy|dec|eor|inc|lda|ldx|ldy|lsr|ora|rol|ror|sbc|sta|stx|sty)$/;
const files = [];
for (const d of ['', 'rt/']) for (const f of readdirSync(join(MJS, 'asm', d))) if (f.endsWith('.asm') && f !== '_equates.asm') files.push([d + f, join(MJS, 'asm', d, f)]);
const ID = /[A-Za-z_][A-Za-z0-9_]*/g;
const LO = /(#|^)\s*<\s*\(?\s*$/, HI = /(#|^)\s*>\s*\(?\s*$/;
for (const [fname, path] of files) {
  for (const raw of readFileSync(path, 'latin1').split(/\r?\n/)) {
    const t = raw.replace(/;.*$/, '').trim(); if (t === '') continue;
    const body = t.replace(/^[A-Za-z_][A-Za-z0-9_]*:\s*/, '');
    const im = /^([a-z]{3})\s+(.*)$/.exec(body), dm = /^!(byte|word)\s+(.*)$/.exec(body);
    if (!im && !dm) continue;
    const operand = im ? im[2] : dm[2], mn = im ? im[1] : null;
    for (const idm of operand.matchAll(ID)) {
      const name = idm[0], v = byName.get(name); if (!v) continue;
      const s = info.get(name); s.refs++; s.mods.add(fname.replace(/\.asm$/, ''));
      const after = operand.slice(idm.index + name.length), before = operand.slice(0, idm.index);
      if (/^\s*\+/.test(after)) s.plus++;
      const xi = /,\s*[xX]\b/.test(after), yi = /,\s*[yY]\b/.test(after);
      if (xi || yi) s.indexed++;
      // `#<name`, and the high byte; in a data word they are written without the #
      const pre = before.split(',').at(-1);
      if (LO.test(pre)) s.lo++;
      if (HI.test(pre)) s.hi++;
      // a zero-page form exists: plain, or ,x for all but ldx/stx/cpx/cpy/bit, or ,y for ldx/stx only
      if (mn && ZPFORM.test(mn) && !/^[#(]/.test(operand.trim()) && !(yi && !/^(ldx|stx)$/.test(mn)) && !(xi && /^(ldx|stx|cpx|cpy|bit)$/.test(mn))) s.zpsave++;
    }
  }
}
const rows = vars.map(v => {
  const s = info.get(v.name); let verdict = 'MOVE'; const why = [];
  if (v.seg === 'ZP') { verdict = 'FIXED'; why.push('zero page'); }
  else if (s.lo !== s.hi) { verdict = 'PAGE'; why.push(`only the ${s.lo > s.hi ? 'low' : 'high'} byte of its address is taken (${s.lo} lo, ${s.hi} hi)`); }
  else if (s.indexed && v.size >= 256) { verdict = 'ALIGN'; why.push('indexed, >= 256 bytes'); }
  if (s.lo && s.lo === s.hi && v.seg !== 'ZP') why.push('pointer (both halves)');
  if (s.indexed && v.seg !== 'ZP') why.push('indexed');
  if (s.plus && v.seg !== 'ZP') why.push('multi-byte');
  return { ...v, refs: s.refs, zpsave: s.zpsave, indexed: s.indexed, lo: s.lo, hi: s.hi, plus: s.plus, mods: [...s.mods], verdict, why: why.join(', ') };
});
writeFileSync(join(MJS, 'build/classify.json'), JSON.stringify(rows));

const sum = {};
for (const r of rows) { const k = `${r.seg}/${r.verdict}`; (sum[k] ??= { n: 0, bytes: 0, unref: 0, zps: 0 }); sum[k].n++; sum[k].bytes += r.size; if (!r.refs) sum[k].unref++; sum[k].zps += r.zpsave; }
console.log('VARIABLES                vars   bytes  unreferenced  zp-save sites');
for (const [k, v] of Object.entries(sum).sort()) console.log(k.padEnd(22), String(v.n).padStart(5), String(v.bytes).padStart(7), String(v.unref).padStart(9), String(v.zps).padStart(12));

const cfg = parseCfg();
const FILEFIXED = new Map(cfg.memory.filter(m => m.file && m.file !== '%O').map(m => [m.name, m]));
const seg = [];
const link = JSON.parse(readFileSync(join(MJS, 'build/img/segments.json'), 'utf8'));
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

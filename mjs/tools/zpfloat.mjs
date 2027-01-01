// zpfloat.mjs -- which of the hand-assigned zero-page variables (asm/zeropage.asm, asm/rt/rt_zeropage.asm) may FLOAT: be rewritten as BSS variables, so that the layout engine (link.mjs, promoteZeroPage with the profile's weights)
// decides what is in zero page and where, as for every other variable. Writes mjs/layout/zpfloat.json (checked in, like zp.json) and prints every group with the reason it stays.
//   node mjs/tools/zpfloat.mjs        (needs mjs/build/classify.json: node mjs/tools/classify.mjs)
// A group STAYS where it is when: it is used as an indirect pointer ((name),y  (name,x)); its address is taken (#<name, #>name); it is indexed (zp,x: the neighbours may be reached); a module that runs with
// bank 1 selected (charhalf, charquad, cqexpand) names it (BSS is bank 0's: only the bottom 1K is common RAM); its address is one the music's code has built in ($30-$33), the KERNAL's ($90 and up) or the CPU port's;
// or the address is written as a number somewhere. The groups' sizes are the program's (the *_hi, *_hy names and the gaps of the layout), not the classifier's guess (the next named variable's distance).
import { readFileSync, readdirSync, writeFileSync } from 'fs';
import { join } from 'path';
const MJS = 'mjs';
const rows = new Map(JSON.parse(readFileSync(join(MJS, 'build/classify.json'), 'utf8')).map(r => [r.name, r]));
// [base name, size, aliases at the same address, derived names (name, offset)]
const G = [
  ['tmple', 1], ['tmps', 1], ['tmp', 2, [], [['tmp_hi', 1]]], ['texIndex', 1], ['texI', 1], ['curX', 1], ['texY', 2, [], [['texY_hi', 1]]], ['height', 1], ['fullheight', 2],
  ['savex', 2, [], [['savex_hi', 1]]], ['angle', 1, ['_playera']], ['cosa', 1], ['sina', 1],
  ['cameraX', 2, ['_playerx'], [['cameraX_hi', 1]]], ['cameraY', 2, ['_playery'], [['cameraY_hi', 1]]],
  ['T1', 1], ['T2', 2, [], [['T2_hi', 1]]], ['PRODUCT', 2, [], [['PRODUCT_hi', 1]]],
  ['vertexCount', 1], ['vertexCounter', 1], ['vertexCounterPP', 1], ['x_L', 2], ['x_R', 2], ['outsideSector', 1],
  ['xToTransform', 2, [], [['xToTransform_hi', 1]]], ['yToTransform', 2, [], [['yToTransform_hi', 1]]],
  ['x0', 2], ['y0', 2], ['x1', 2], ['y1', 2], ['dx', 1], ['dy', 1], ['sx', 2], ['sy', 2], ['ndxp1', 1], ['err', 1], ['addr', 2], ['chk', 1], ['drewAPixel', 1],
  ['edgeIndex', 1], ['sectorIndex', 1], ['numberOfVerts', 1],
  ['keys', 1], ['ctrlKeys', 1], ['numkeys', 1],
  ['tmp1', 1, [], [], 'rt_zeropage'], ['tmp2', 1, [], [], 'rt_zeropage'], ['tmp3', 1, [], [], 'rt_zeropage'], ['tmp4', 1, [], [], 'rt_zeropage'],
];
const src = [];
for (const d of ['', 'rt/']) for (const f of readdirSync(join(MJS, 'asm', d))) if (f.endsWith('.asm')) src.push([f, readFileSync(join(MJS, 'asm', d, f), 'latin1')]);
for (const f of readdirSync(join(MJS, 'generators'))) if (f.endsWith('.mjs')) src.push(['gen/' + f, readFileSync(join(MJS, 'generators', f), 'latin1')]);
const all = src.map(([, t]) => t).join('\n');
const dIdx = n => new RegExp('\\b' + n + '(\\s*\\+\\s*\\d+)?\\s*,\\s*[xyXY]\\b').test(all);      // name,x  name+2,y: direct indexing ((name),y is a pointer)
const isPtr = n => new RegExp('\\(\\s*' + n + '(\\s*\\+\\s*\\d+)?\\s*(\\)|,)').test(all);
// the numbers written as zero-page operands (not immediate): $xx after a mnemonic
const lit = new Set();
for (const [, t] of src) for (const l of t.split(/\r?\n/)) { const m = /^\s*(?:[a-z]{3}|[a-z]{3}\s*\.)\s+\(?\$([0-9a-fA-F]{2})(?![0-9a-fA-F])/.exec(l.replace(/;.*$/, '')); if (m && !/^\s*[a-z]{3}\s+#/.test(l)) lit.add(parseInt(m[1], 16)); }
const B1 = /^(charhalf|charquad|cqexpand)$/;
const out = [], why = [];
for (const [base, size, aliases = [], derived = [], mod = 'zeropage'] of G) {
  const r = rows.get(base); if (!r) { why.push([base, 'no row in the classification']); continue; }
  const names = [base, ...aliases], all2 = [...names, ...derived.map(d => d[0])];
  const rs = all2.map(n => rows.get(n)).filter(Boolean);
  const reasons = [];
  if (r.addr < 2 || (r.addr >= 0x30 && r.addr <= 0x33) || r.addr >= 0x90) reasons.push(`address $${r.addr.toString(16)} is the CPU port's, the music's or the KERNAL's`);
  if (names.some(isPtr)) reasons.push('used as an indirect pointer');
  if (rs.some(x => x.lo || x.hi)) reasons.push('its address is taken');
  if (all2.some(dIdx)) reasons.push('indexed');
  const nb = [...rows.values()].find(o => o.seg === 'ZP' && dIdx(o.name) && o.addr < r.addr && r.addr - o.addr < 4);      // indexing reaches the bytes after it: a neighbour (the bytes after it, as far as a 16-bit pair of pairs reaches: 4) stays where it is
  if (nb) reasons.push('within 4 bytes after ' + nb.name + ', which is indexed');
  const m1 = [...new Set(rs.flatMap(x => x.mods))].filter(m => B1.test(m)); if (m1.length) reasons.push('named by a bank-1 module (' + m1.join(',') + ')');
  for (let i = 0; i < size; i++) if (lit.has(r.addr + i)) reasons.push(`$${(r.addr + i).toString(16)} is written as a number`);
  if (reasons.length) why.push([base, reasons.join('; ')]); else out.push({ module: mod, names, size, derived: derived.map(([n, o]) => ({ name: n, off: o })), addr: r.addr });
}
writeFileSync(join(MJS, 'layout/zpfloat.json'), JSON.stringify({ comment: 'generated by tools/zpfloat.mjs: the hand-assigned zero-page variables that float (link.mjs rewrites them as BSS; the layout engine picks the zero page)', groups: out }, null, 1) + '\n');
console.log(`${out.length} groups float (${out.reduce((s, g) => s + g.size, 0)} bytes): ${out.map(g => g.names[0]).join(' ')}`);
console.log('stay:'); for (const [n, w] of why) console.log('  ' + n.padEnd(16), w);

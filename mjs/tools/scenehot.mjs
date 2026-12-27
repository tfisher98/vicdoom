// scenehot.mjs <imgDir> <dumpDir> [top] -- where the render's cycles go over the dumped scenes (tools/scenedump.mjs): the replay of each scene in the emulator, every instruction's cycles attributed to the nearest
// code label below it (a routine, or a part of one: hs* = the span walk, hw* = the wall columns, ...), summed over the scenes; per frame
import { readFileSync } from 'fs';
import { join } from 'path';
import { CPU } from './emu.mjs';
const [img, dir, top = '30'] = process.argv.slice(2);
const S = JSON.parse(readFileSync(join(img, 'syms.json'), 'utf8')), names = JSON.parse(readFileSync(join(dir, 'names.json'), 'utf8'));
const labs = Object.entries(S).filter(([n, a]) => a >= 0x1000 && a < 0xc000 && !/^__|_L[0-9A-F]{4}$|^cq[a-z]*[0-9]+$/.test(n)).sort((a, b) => a[1] - b[1]);
const lo = new Map(); for (const [n, a] of labs) if (!lo.has(a)) lo.set(a, n);
const keys = [...lo.keys()].sort((a, b) => a - b);
const owner = pc => { let l = 0, h = keys.length - 1; while (l < h) { const m = (l + h + 1) >> 1; if (keys[m] <= pc) l = m; else h = m - 1; } return lo.get(keys[l]); };
const cyc = new Map(); let total = 0;
for (const name of names) {
  const rm = Uint8Array.from(readFileSync(join(dir, name + '.bin'))), m1 = readFileSync(join(dir, name + '.b1'));
  const cpu = new CPU(rm), rb1 = new Uint8Array(65536); rb1.set(m1, 0x4000); let rcr = 0x0e;
  cpu.rd = q => { q &= 0xffff; return q === 0xff00 ? rcr : q >= 0x4000 && (rcr & 0x40) ? rb1[q] : rm[q]; };
  cpu.wr = (q, w) => { q &= 0xffff; w &= 255; if (q === 0xff00) rcr = w; else if (q >= 0x4000 && (rcr & 0x40)) rb1[q] = w; else rm[q] = w; };
  cpu.sp = 0xee; cpu.push(0x02); cpu.push(0xff); cpu.pc = S._displayRenderFrame;
  let last = 0, pc0 = cpu.pc;
  cpu.run([0x0300], 5e7, c => { const d = c.cycles - last; last = c.cycles; if (d) { const o = owner(pc0); cyc.set(o, (cyc.get(o) ?? 0) + d); } pc0 = c.pc; });
  total += cpu.cycles;
}
const rows = [...cyc].sort((a, b) => b[1] - a[1]);
console.log(`${names.length} scenes, ${Math.round(total / names.length)} cycles per frame`);
for (const [n, c] of rows.slice(0, +top)) console.log(n.padEnd(34), String(Math.round(c / names.length)).padStart(8), (100 * c / total).toFixed(1).padStart(6) + '%');
// the groups of the wall code (new: hrwalls.asm, old: display_geometry.asm's drawWall and its helpers) and the rest of the render
const G = [['the span walk + walls (new)', /^(hs|hw|dw|_exp2_24$|_dwHole)/], ['the span walk + walls (old)', /^(_drawWall|_texU|_texNext|_texStep|_texCol|_texInit|_linw|_exp2_24|_drawColumn$|_drawSpans|_ffeis|_drawDoor|_dwHole)/], ['the pair loop + present', /^(cqDrawPair|cqp_|cqk_|_cq_present)/], ['vertex transform', /^(_transformSector|_preTransform|_leftShift4ThenDiv|clampIntToChar)/], ['log / exp / div / multiply', /^(log2|exp2|_div88|_fastMultiply|core_math)/], ['objects', /^(_drawObject|_drawColumnTransparent|cqo|_texFrame|_getWidthFromHeight|_getObjectTexIndex|_recordObject|_testFilled)/]];
console.log('--- groups');
for (const [t, re] of G) { let s = 0; for (const [n, c] of cyc) if (re.test(n)) s += c; if (s) console.log(t.padEnd(34), String(Math.round(s / names.length)).padStart(8), (100 * s / total).toFixed(1).padStart(6) + '%'); }

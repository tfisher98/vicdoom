// scenereplay.mjs <imgDir> <dumpDir> <out.json> -- replay the render of each dumped scene (tools/scenedump.mjs) in the emulator (bank 1 modelled by CR bit 6) and record what the wall code produced: the 80 columns'
// heights and texture pointers (cqH, cqPLO, cqPHI), the filled table, the centre-of-view type and item, the automap's seen edges, and the finished buffer's 40 x 40 cells. Same dumps from two builds of
// the same game state must give the same record (the tests of the wall code's rewrite): compare with tools/scenecmp.mjs
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { CPU } from './emu.mjs';
import { BAND_PAGE, NB } from '../generators/charhalf.mjs';
const [img, dir, out] = process.argv.slice(2);
const S = JSON.parse(readFileSync(join(img, 'syms.json'), 'utf8')), names = JSON.parse(readFileSync(join(dir, 'names.json'), 'utf8'));
const res = {}; const t0 = Date.now();
for (const name of names) {
  const rm = Uint8Array.from(readFileSync(join(dir, name + '.bin'))), m1 = readFileSync(join(dir, name + '.b1'));
  const cpu = new CPU(rm), rb1 = new Uint8Array(65536); rb1.set(m1, 0x4000); let rcr = 0x0e;
  cpu.rd = q => { q &= 0xffff; return q === 0xff00 ? rcr : q >= 0x4000 && (rcr & 0x40) ? rb1[q] : rm[q]; };
  cpu.wr = (q, w) => { q &= 0xffff; w &= 255; if (q === 0xff00) rcr = w; else if (q >= 0x4000 && (rcr & 0x40)) rb1[q] = w; else rm[q] = w; };
  const back0 = rm[S.cqBack], seen0 = Array.from(rm.subarray(S.edgesSeen, S.edgesSeen + 25));      // what the automap had seen before this frame: the render's own additions are compared, not the history
  cpu.sp = 0xee; cpu.push(0x02); cpu.push(0xff); cpu.pc = S._displayRenderFrame;
  let cycles = 0;
  cpu.run([0x0300], 5e7); cycles = cpu.cycles;
  const arr = (a, n) => Array.from(rm.subarray(a, a + n));
  const base = back0;      // the buffer this frame draws into (cqBack before the toggle at the end)
  const cells = []; for (let j = 0; j < NB; j++) cells.push(Array.from(rb1.subarray(BAND_PAGE[j] + base, BAND_PAGE[j] + base + 40)));
  // the game state the render depends on (what two runs of one scene must share for their renders to be comparable): the pose, the objects, the doors and the edges' textures
  const st = [S._playera, S._playerx, S._playerx + 1, S._playery, S._playery + 1, S._playerSector].map(a => rm[a]).concat(arr(S.objXlo, 48), arr(S.objXhi, 48), arr(S.objYlo, 48), arr(S.objYhi, 48), arr(S.objSec, 48), arr(S.objType, 48), arr(S.doorStatus, 200), arr(S.edgeTex, 200), [rm[S._frame]]);
  let h = 0; for (const b of st) h = (Math.imul(h, 31) + b) | 0;
  res[name] = { state: h, pose: st.slice(0, 6), cycles, cqH: arr(S.cqH, 80), cqPLO: arr(S.cqPLO, 80), cqPHI: arr(S.cqPHI, 80), filled: arr(S.filled, 80), type: rm[S._typeAtCenterOfView], item: rm[S._itemAtCenterOfView], seen: arr(S.edgesSeen, 25).map((b, i) => b & ~seen0[i]), cells };
}
writeFileSync(out, JSON.stringify(res));
console.log(`${names.length} scenes replayed in ${((Date.now() - t0) / 1000).toFixed(1)} s -> ${out}`);

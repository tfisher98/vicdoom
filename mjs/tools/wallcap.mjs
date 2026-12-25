// wallcap.mjs <d64> <imgDir> <out.json> -- play level 1 in x128 (the `colwalk` scenario: a full 64K capture every 10 frames), then replay each captured frame in the 6502 emulator and
// record, for every drawWall call, the wall as the game saw it (view-space x1, y1, dx, dy as the game's own integers, x_L, x_R, fit, edge length) and every drawColumn call it made
// (curX, h, texI, curY). Input to tools/viewmodel.mjs, the error model of analytic projection. One VICE.
import { readFileSync, writeFileSync } from 'fs';
import { runScenario } from './scenario.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';
import { CPU } from './emu.mjs';
const [d64, img, out] = process.argv.slice(2);
const S = JSON.parse(readFileSync(`${img}/syms.json`, 'utf8'));
const big = S._setupBitmapBig !== undefined;
const r = await runScenario(d64, img, SCENARIOS.colwalk);
const s8 = v => (v << 24) >> 24, w16 = (m, a) => ((m[a] | m[a + 1] << 8) << 16) >> 16;
const frames = [];
for (const hit of Object.keys(r.checkpoints).map(Number).sort((a, b) => a - b)) {
  const mem = Uint8Array.from(r.checkpoints[hit].mem_0 ?? []); if (mem.length !== 65536) continue;
  const cpu = new CPU(mem); cpu.sp = 0xee; const STOP = 0x0300;
  cpu.push((STOP - 1) >> 8); cpu.push((STOP - 1) & 255); cpu.pc = S._displayRenderFrame;
  const walls = []; let cur = null;
  cpu.run([STOP], 20e6, c => {
    if (c.pc === S._drawWall_L0069 && !cur) {
      cur = { xL: s8(mem[S._drawWall_args + 1]), xR: s8(mem[S._drawWall_args]), x1: w16(mem, S._drawWall_L0033), y1: w16(mem, S._drawWall_L0036), dx: w16(mem, S._drawWall_L0039), dy: w16(mem, S._drawWall_L003C),
        fit: mem[S._drawWall_L0048], len: mem[S._drawWall_L0030], cols: [] };
      walls.push(cur);
    } else if (c.pc === S._drawColumn && cur) cur.cols.push({ x: s8(mem[S.dc_curX]), h: c.a, texI: mem[S.dc_texI], tex: mem[S.dc_texIndex], curY: w16(mem, S.dc_curY) });
    else if (c.pc === S._drawWall_ret) cur = null;
  });
  frames.push({ hit, walls });
}
writeFileSync(out, JSON.stringify({ big, frames }));
const nw = frames.reduce((a, f) => a + f.walls.length, 0), nc = frames.reduce((a, f) => a + f.walls.reduce((b, w) => b + w.cols.length, 0), 0);
console.log(`${big ? 'big' : 'default'} build: ${frames.length} frames, ${nw} walls, ${nc} wall columns -> ${out}`);

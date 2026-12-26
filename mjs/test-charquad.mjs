// test-charquad.mjs <frames|levels> <d64> <imgDir> -- what the game-state baselines cannot say about a CHARQUAD=1 build (they are only valid for what is not drawn):
//   frames: level 1, played in x128, with the 64K memory captured at frames 520, 600, 640, 700: at each the 40x24 screen the VIC shows equals what the model (tools/charquad.mjs) makes of the
//           columns the game recorded, and the view is not empty (some column has a wall)
//   levels: the level change path (scenario `levels`: the end-of-level summary, the disk loads of levels 2-9 and their music) runs to its end -- it hung once, when the screen buffers sat on the
//           KERNAL's variables ($0a00). The state of that run is not compared: the summary's waits are timed by the IRQ, the frames in them are not the original's.
// One VICE per run; test-all runs the two modes as separate steps (a second VICE started by the same process after the first one's scenario stalled in one attempt).
import { readFileSync } from 'fs';
import { runScenario } from './tools/scenario.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
const [mode, d64, img] = process.argv.slice(2);
const fails = [];
const HR = process.env.HALFRES === '1', HK = HR ? 2 : 1;      // HALFRES: heights are twice the original's
if (mode === 'frames' && HR) {
  // HALFRES: the bands' pages in bank 1 (the CPU's view with CR = $7e) against the model (tools/hrcheck.mjs); the transparent objects are not drawn yet
  const { verifyHR } = await import('./tools/hrcheck.mjs');
  const S = JSON.parse(readFileSync(`${img}/syms.json`, 'utf8'));
  const cps = (process.env.CPS ?? '520,550,600,640,700,720,750').split(',').map(Number);
  const r = await runScenario(d64, img, { ...SCENARIOS.level1, name: 'cq1', hits: Math.max(...cps) + 2, checkpoints: cps, extraMem: [[0, 0x10000], [0x4000, 0xc000, 0x7e]] });
  for (const hit of cps) {
    const m = Uint8Array.from(r.checkpoints[hit]?.mem_0 ?? []), m1 = Uint8Array.from(r.checkpoints[hit]?.mem_4000_7e ?? []);
    if (m.length !== 65536 || m1.length !== 0xc000) { fails.push(`no memory image at frame ${hit}`); continue; }
    // the transparent objects of the frame: replay the frame in the emulator and take the calls of _drawColumnTransparent (their arguments come from the objects and the player, which the dump has)
    const { CPU } = await import('./tools/emu.mjs'); const rm = Uint8Array.from(m), cpu = new CPU(rm), calls = [];
    cpu.sp = 0xee; cpu.push(0x02); cpu.push(0xff); cpu.pc = S._displayRenderFrame;
    cpu.run([0x0300], 5e7, c => { if (c.pc === S._drawColumnTransparent) calls.push({ x: (((rm[S.dct_curX] << 24) >> 24) + 40), h: c.a, tex: rm[S.dct_texIndex], ti: rm[S.dct_texI], sy: rm[S.dct_texYStart], ht: rm[S.dct_texYEnd], curY: rm[S.dct_curY] | rm[S.dct_curY + 1] << 8 }); });
    const v = await verifyHR(m, m1, S, img, calls);
    console.log(`frame ${hit}: buffer ${v.base}, ${v.bad} of ${40 * 40} cells differ, ${v.heights.filter(h => h > 0).length} columns with a wall, ${calls.length} transparent object columns`);
    if (v.bad) fails.push(`frame ${hit}: ${v.bad} cells differ from the model (bands ${v.bands}; pairs ${v.pairs}) ${v.diffs.join('; ')}`);
    if (!v.heights.some(h => h > 0)) fails.push(`frame ${hit}: no wall in the view`);
  }
} else if (mode === 'frames') {
  const { verifyDump } = await import('./tools/cqcheck.mjs');
  const S = JSON.parse(readFileSync(`${img}/syms.json`, 'utf8'));
  const cps = (process.env.CPS ?? '520,550,600,640,700,720,750').split(',').map(Number);
  const r = await runScenario(d64, img, { ...SCENARIOS.level1, name: 'cq1', hits: Math.max(...cps) + 2, checkpoints: cps, extraMem: [[0, 0x10000]] });
  for (const hit of cps) {
    const m = Uint8Array.from(r.checkpoints[hit]?.mem_0 ?? []);
    if (m.length !== 65536) { fails.push(`no memory image at frame ${hit}`); continue; }
    // the transparent objects of the frame: replay the frame in the emulator and take the calls of _drawColumnTransparent (their arguments come from the objects and the player, which the dump has)
    const { CPU } = await import('./tools/emu.mjs'); const rm = Uint8Array.from(m), cpu = new CPU(rm), calls = [];
    cpu.sp = 0xee; cpu.push(0x02); cpu.push(0xff); cpu.pc = S._displayRenderFrame;
    let fo = null;     // a flipped object's texture columns must start at its start column and only go down (they once started at 0 and wrapped: the left edge of the soldier was the far edge)
    cpu.run([0x0300], 5e7, c => {
      if (c.pc === S._drawObject_L0166) fo = { flip: rm[S._drawObject_L00F7], u: rm[S._drawObject_L00FD + 1], ti: [] };
      if (c.pc === S._drawColumn && fo?.flip) fo.ti.push(rm[S.dc_texI]);
      if (c.pc === S._drawObject_ret && fo?.flip) { const d = fo.ti.some((x, i) => i && x > fo.ti[i - 1]); if (fo.ti.length && (fo.ti[0] !== fo.u || d)) fails.push(`frame ${hit}: a flipped object's texture columns ${fo.ti.join(',')} (start ${fo.u})`); fo = null; }
      if (c.pc === S._drawColumnTransparent) calls.push({ x: (((rm[S.dct_curX] << 24) >> 24) + 40), h: c.a, tex: rm[S.dct_texIndex], ti: rm[S.dct_texI], sy: rm[S.dct_texYStart], ht: rm[S.dct_texYEnd], curY: rm[S.dct_curY] | rm[S.dct_curY + 1] << 8 });
    });
    const v = await verifyDump(m, S, img, calls);
    console.log(`frame ${hit}: screen $${v.screen.toString(16)}, ${v.bad} of 960 cells differ, ${v.heights.filter(h => h > 0).length} columns with a wall, ${calls.length} transparent object columns`);
    if (v.bad) fails.push(`frame ${hit}: ${v.bad} cells differ from the model (rows ${v.rows}; pairs ${v.pairs})`);
    if (!v.heights.some(h => h > 0)) fails.push(`frame ${hit}: no wall in the view`);
  }
  // _drawColumnTransparent against the model (tools/cqcheck.mjs overlayColumn): 80 columns with random pieces (texture, piece rows, h from 1 to 127, step = 4096 / h) over the first frame's
  // screen buffer, run in the emulator; the buffer afterwards must equal the model's
  {
    const { CPU } = await import('./tools/emu.mjs');
    const { overlayColumn } = await import('./tools/cqcheck.mjs');
    const m = Uint8Array.from(r.checkpoints[cps[0]].mem_0), call = (pc, a) => { const cpu = new CPU(m); cpu.sp = 0xee; cpu.push(0x02); cpu.push(0xff); cpu.pc = pc; cpu.a = a ?? 0; cpu.run([0x0300], 5e7); };
    m[S.cqBack] = 0;     // the code draws into $0400
    const codes = Array.from({ length: 24 }, (_, y) => Array.from(m.subarray(0x400 + y * 40, 0x400 + y * 40 + 40)));
    let seed = 12345; const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
    for (let k = 0; k < 80; k++) {
      const ht = [4, 8, 16, 32][rnd(4)], sy = ht === 32 ? 0 : rnd(Math.floor((32 - ht) / 8) + 1) * 8, h = 1 + rnd(127), a = { x: rnd(80), h, tex: rnd(26), ti: rnd(16), sy, ht, curY: Math.min(32767, Math.floor(32768 / h)) };
      m[S.dct_curX] = (a.x - 40) & 255; m[S.dct_texIndex] = a.tex; m[S.dct_texI] = a.ti; m[S.dct_texYStart] = sy; m[S.dct_texYEnd] = ht; m[S.dct_curY] = a.curY & 255; m[S.dct_curY + 1] = a.curY >> 8;
      call(S._drawColumnTransparent, h); await overlayColumn(codes, a, img);
    }
    let bad = 0; for (let y = 0; y < 24; y++) for (let x = 0; x < 40; x++) if (m[0x400 + y * 40 + x] !== codes[y][x]) bad++;
    console.log(`drawColumnTransparent: 80 random columns, ${bad} cells differ from the model`);
    if (bad) fails.push(`drawColumnTransparent: ${bad} cells differ from the model`);
  }
} else if (mode === 'pose') {
  // the player put in the corner of level 1 sector 29 (x $f1ef, y $025c, angle $12) where a vertex at y = 2, x = -2738 made the projection wrap (a quotient of 2^15 and over came out of the exp2 with the
  // other sign): the walls of the whole sector vanished (a user's snapshot, d:/retro/vicdoom/glitch.bin). Every column must have a wall.
  const S = JSON.parse(readFileSync(`${img}/syms.json`, 'utf8'));
  // a second pose (sector 29, x $f3b5, y $09e6, angle 8; a user's snapshot): the wall running down the corridor ends at column 20; its line ran on to column 19 (h=2 between 10 and 9)
  const poses = [{ at: [0xef, 0xf1, 0x5c, 0x02, 0x12], check: H => { const none = H.filter(h => h === 0).length; return none ? `${none} columns have no wall: ${H.join(' ')}` : null; } },
    { at: [0xb5, 0xf3, 0xe6, 0x09, 0x08], check: H => (H[19] < 8 * HK || H[19] > 12 * HK) ? `column 19 has h=${H[19]} between ${H[18]} and ${H[20]}: ${H.slice(12, 24).join(' ')}` : null },
    // a third (x $f318, y $08a2, angle 7): the near wall ends at column 23; the edge after it is one column wide and its ray misses it (denom <= 0): column 24 was left empty, the far wall's
    { at: [0x18, 0xf3, 0xa2, 0x08, 0x07], check: H => (H[24] < 6 * HK || H[24] > 10 * HK) ? `column 24 has h=${H[24]} between ${H[23]} and ${H[25]}` : null }];
  for (const p of poses) {
    const [x0, x1, y0, y1, ang] = p.at;
    const sc = { name: 'pose', hits: 440, events: [...SCENARIOS.level1.events, { at: 430, poke: { _playerx: [x0, x1], _playery: [y0, y1], _playera: ang, _playerSector: 0x1d } }], holds: [], checkpoints: [433], extraMem: [[0, 0x10000]] };
    const r = await runScenario(d64, img, sc);
    const m = Uint8Array.from(r.checkpoints[433]?.mem_0 ?? []);
    if (m.length !== 65536) { fails.push('no memory image'); continue; }
    const H = Array.from(m.subarray(S.cqH, S.cqH + 80)), e = p.check(H);
    console.log(`pose x=${(x1 << 8 | x0).toString(16)}: ${80 - H.filter(h => h === 0).length} of 80 columns have a wall${e ? ' -- ' + e.slice(0, 80) : ''}`);
    if (e) fails.push(e);
  }
} else if (mode === 'levels') {
  const lv = SCENARIOS.levels;
  try { await runScenario(d64, img, { ...lv, checkpoints: [] }); console.log(`${lv.hits} frames through the summary screens and the loads of levels 2-9`); }
  catch (e) { fails.push(e.message); }
} else { console.error('usage: test-charquad.mjs frames|levels|pose <d64> <imgDir>'); process.exit(2); }
console.log(fails.length ? 'FAIL ' + fails.join('; ') : 'PASS');
process.exit(fails.length ? 1 : 0);

// test-skywindow.mjs -- the skybox and a window: a room with the skybox seen through a window shows its sky. The window of the fixture level (tests/levels/e1m1-portalfan.asm: the face edge 129 in the sector 30, the sill 33, the far edge 127 of
// the sector 31) is looked at from sector 30, with the four combinations of the near room (30) and the room beyond (31) having the skybox (the scheme 3) or not. Compared with the frame of no skybox at all (the same pose, the same walls) the
// picture of the window's pairs may differ only
//   in the opening, over the far walls: from the far wall's top (d >= hFar, the heights the arrays keep) to the top of the opening (d < half the face's height), and there only if the room beyond has the skybox: the pixel is then the sky's
//   above the face: (d >= the face's height), and there only if the near room has: the pixel is then the sky's
// and every pixel that may be the sky's is (so the sky shows through the window and nowhere else). The geometry is read from the calls of the sky routine for one pair (cqSkyPairGo: the heights in $f9 $fa, the limits in $fe $ff).
import { execFileSync } from 'child_process';
import { createRequire } from 'module';
import { readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { runScenarioFast } from './tools/scenfast.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
import { SKY_TEX, SKY_PROFILE, SKY_COLOFF } from './generators/sky.mjs';
import { BAND_PAGE } from './generators/charhalf.mjs';
const HERE = dirname(fileURLToPath(import.meta.url)), LVL = join(HERE, 'tests/levels/e1m1-portalfan.asm'), D64 = join(HERE, 'build/portalfan/doom128.d64');
if (process.env.PORTALFAN_NOBUILD !== '1' && !process.env.SKYWINDOW_REUSE) execFileSync(process.execPath, [join(HERE, 'build.mjs')], { cwd: join(HERE, '..'), stdio: 'pipe', maxBuffer: 1 << 26, env: { ...process.env, BUILD_VARIANT: 'portalfan', LEVEL1: LVL, HALFRES: '1', CHARQUAD: '1', LINWALL: '1' } });
const LL = createRequire(import.meta.url)('./tools/leveled/level.cjs'), L = LL.parse(readFileSync(LVL, 'utf8'));
const r = await runScenarioFast(D64, join(HERE, 'build/portalfan/img'), { ...SCENARIOS.level1, name: 'skywin', hits: 440, checkpoints: [] });
const m = r.machine, A = n => m.addr(n), M = m.m0, c = m.cpu;
let cases = 0, bad = 0; const fail = s => { bad++; if (bad < 8) console.log('  FAIL:', s); };
const SC = A('secColor'), PAIR = A('cqSkyPairGo');
const setScheme = (a, b) => { for (let i = 0; i < 64; i++) M[SC + i] = 0; M[SC + 30] = a; M[SC + 31] = b; };
const put = (x, y, s, a) => { for (const [v, lo] of [[x, '_playerx'], [y, '_playery']]) { const q = Math.round(v * 256) & 0xffff; M[A(lo)] = q & 255; M[A(lo) + 1] = q >> 8; } M[A('_playerSector')] = s; c.push(0xff); c.push(0xf9); c.a = a; c.pc = A('_setCameraAngle'); for (let i = 0; i < 1e5 && c.pc !== 0xfffa; i++) m.step(); };
const snap0 = Uint8Array.from(M), snap1 = Uint8Array.from(m.m1), regs = { a: c.a, x: c.x, y: c.y, sp: c.sp, pc: c.pc, c: c.c, z: c.z, n: c.n, v: c.v, d: c.d, i: c.i };
const restore = () => { M.set(snap0); m.m1.set(snap1); Object.assign(c, regs); };
const pixel = (back, col, rr) => { const cc = m.m1[BAND_PAGE[rr >> 1] + back + (col >> 1)], up = !(rr & 1), hb = col & 1 ? (up ? 6 : 2) : (up ? 7 : 3), lb = hb - 2; return ((cc >> hb) & 1) << 1 | ((cc >> lb) & 1); };
// a frame of the pose with the schemes (a, b): the picture (80 x 40), the heights of the arrays, the calls of the pair routine
const frame = (x, y, ang, a, b) => { restore(); setScheme(a, b); put(x, y, 30, ang); const back = M[A('cqBack')], calls = new Map(); c.push(0xff); c.push(0xf9); c.pc = A('_displayRenderFrame');
  for (let i = 0; i < 5e6 && c.pc !== 0xfffa; i++) { if (c.pc === PAIR) { const e = calls.get(M[0xfb]) || []; e.push({ h: [M[0xf9], M[0xfa]], cap: [M[0xfe], M[0xff]], cell: M[0xfb] }); calls.set(M[0xfb], e); } m.step(); }
  if (c.pc !== 0xfffa) throw new Error('no return');
  const pix = Array.from({ length: 80 }, (_, col) => Array.from({ length: 40 }, (_, rr) => pixel(back, col, rr)));
  return { pix, calls, back, ang, far: Array.from({ length: 80 }, (_, k) => M[0x200 + k]), rea: Array.from({ length: 40 }, (_, p) => M[0x336 + p]), win: M[0x30e] }; };
let frames = 0, openingSky = 0, aboveSky = 0, windowFrames = 0;
const poses = []; for (let x = -2.5; x <= 2.5; x += 1.25) for (let y = 0.5; y <= 6.5; y += 1.5) if (LL.inside(L, 30, x, y)) for (let a = 40; a <= 56; a += 4) poses.push([x, y, a]);
for (const [x, y, a] of poses) {
  const base = frame(x, y, a, 0, 0), both = frame(x, y, a, 3, 3); if (!base.win) continue; windowFrames++;
  const others = { '3,0': frame(x, y, a, 3, 0), '0,3': frame(x, y, a, 0, 3), '3,3': both };
  // the sky's pixel of the column
  const sky = (col, rr) => SKY_TEX[SKY_PROFILE[(5 * (base.ang & 31) + SKY_COLOFF[col]) % 160] + rr];
  // the calls of the frame with both: a window pair has a call without limits (above the face) and one with (the opening)
  for (const [k, F] of Object.entries(others)) { const skyA = k[0] === '3', skyB = k[2] === '3'; frames++;
    for (let p = 0; p < 40; p++) { if (base.rea[p] >= 21) continue; const calls = both.calls.get(base.back + p) || []; const A_ = calls.find(q => !q.cap[0] && !q.cap[1]), B_ = calls.find(q => q.cap[0] || q.cap[1]);
      for (const col of [2 * p, 2 * p + 1]) { const j = col & 1;
        for (let rr = 0; rr < 40; rr++) { const d = 39 - rr; let want = base.pix[col][rr], tag = 'unchanged';
          if (skyA && A_ && d >= A_.h[j]) { want = sky(col, rr); tag = 'above the face'; }
          else if (skyB && B_ && d >= base.far[col] && d < B_.cap[j]) { want = sky(col, rr); tag = 'in the opening'; }
          const got = F.pix[col][rr]; if (got !== want) { fail(`window pose (${x}, ${y}) angle ${a}, schemes ${k}: column ${col} row ${rr} (${tag}): pixel ${got}, ${want} wanted`); }
          if (tag === 'in the opening' && want === 2) openingSky++; if (tag === 'above the face' && want === 2) aboveSky++; } } } }
}
cases = frames;
if (!windowFrames) fail('no pose showed the window (cqWin)');
if (!openingSky) fail('no pixel of the sky was seen in the opening of the window');
console.log(`${bad ? 'FAIL' : 'PASS'}: ${frames} frames (${windowFrames} poses in front of the window, the schemes of the two rooms 3 / 0, 0 / 3, 3 / 3 against neither): the sky is where it should be in the window pairs only (${openingSky} blue pixels in the opening, ${aboveSky} above the face), the rest of them as without the skybox, ${bad} wrong`);
process.exit(bad ? 1 : 0);

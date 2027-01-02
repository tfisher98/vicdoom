// test-sky.mjs <d64> <imgDir> -- the skybox (the colour schemes 2 and 3), on the headless machine, level 1 at a frame. The sky is over the walls of the SECTOR THAT IS DRAWN, not the player's: hsDrawWall marks the pairs of the
// columns of a wall of a sector with the skybox (cqREa $fe), the sky routine of bank 1 draws the sky above the walls in the marked pairs. The picture is decoded back to pixels; which sector drew each column is recorded while
// the frame is drawn (a hook at hwNoLit: hsSec, the wall set up last owns the columns whose height was stored since: a column an object or a nearer wall holds has no sky over it), and every pixel above a wall column's top (distance from the horizon d >= the column's height h) is:
//   the sky's texel SKY_TEX[s + r], s = SKY_PROFILE[5 * (angle & 31) + COLOFF[c]], r the pixel row from the top of the view, if the wall that drew the column is a wall of a sector with the skybox (the mark is a bit a column in
//   the pair's byte of cqREa: $fd left, $fe right, $fc both, $ff neither), else 0
//   1. the tables in bank 1 (the file PCQSKY) are the generator's, the entry is cqSkyGo
//   2. one sector with the skybox (the scheme 3 or 2), the others the scheme 0: from every sector at several angles the pixels are as said: the sky over the walls of that sector and only of it, seen from another sector too (through a portal)
//   3. all the sectors of the scheme 3: every pixel above a wall is the sky; a turn moves the mountains the way it moves the walls
//   4. the scheme 0 everywhere: no blue at all (the same frames), also after frames with the sky (the pair loop redraws the rows the sky wrote)
//   5. no wall at all (every height 0), every pair marked for both columns ($fc): the whole upper half is sky, from the row 0 (the rows of the full routine only); not marked: nothing
import { runScenarioFast } from './tools/scenfast.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
import { SKY_ADDR, SKY_ENTRY, SKY_TEX, SKY_PROFILE, SKY_COLOFF, SKY_AL, SKY_AR } from './generators/sky.mjs';
import { BAND_PAGE } from './generators/charhalf.mjs';
const [d64, img] = process.argv.slice(2);
const r = await runScenarioFast(d64, img, { ...SCENARIOS.level1, name: 'sky', hits: 440, checkpoints: [] });
const m = r.machine, A = n => m.addr(n), M = m.m0;
let cases = 0, bad = 0; const fail = s => { bad++; if (bad < 8) console.log('  FAIL:', s); };
const OWN = A('hwNoLit'), GO = A('hsGo'), own = new Array(80).fill(-1);      // which sector's wall stored each column's height (-2: an object, -1: nothing)
const render = () => { const back = M[A('cqBack')], c = m.cpu; own.fill(-1); const prev = new Array(80).fill(0); let pending = null;
  const flush = () => { for (let x = 0; x < 80; x++) { const h = M[0x200 + x]; if (!prev[x] && h) own[x] = pending === null ? -2 : pending; prev[x] = h; } };      // (the columns whose height was stored since the last event belong to the wall set up last)
  c.push(0xff); c.push(0xf9); c.pc = A('_displayRenderFrame');
  for (let i = 0; i < 5e6 && c.pc !== 0xfffa; i++) { if (c.pc === GO) { flush(); pending = null; } else if (c.pc === OWN) { flush(); pending = M[A('dwLayer')] === 0 && M[A('dwFarOnly')] === 0 ? M[A('hsSec')] : null; } m.step(); }
  flush(); if (c.pc !== 0xfffa) throw new Error('no return from the frame'); return back; };
// the pixel (column c 0..79, row r 0..79 from the top) of the drawn buffer: the char of the band r >> 1 in the pair c >> 1, its quadrant
const pixel = (back, c, r) => { const cc = m.m1[BAND_PAGE[r >> 1] + back + (c >> 1)], up = !(r & 1), hb = c & 1 ? (up ? 6 : 2) : (up ? 7 : 3), lb = hb - 2; return ((cc >> hb) & 1) << 1 | ((cc >> lb) & 1); };
// 1. the tables
{ const T = (a, v) => v.every((x, i) => m.m1[a + i] === x);
  cases++; if (!T(SKY_ADDR, SKY_COLOFF)) fail('the column angles in bank 1 are not the generator\'s');
  cases++; if (!T(SKY_ADDR + 80, Array.from({ length: 240 }, (_, i) => SKY_PROFILE[i % 160]))) fail('the mountain profile in bank 1 is not the generator\'s');
  cases++; if (!T(SKY_ADDR + 320, SKY_AL) || !T(SKY_ADDR + 384, SKY_AR)) fail('the sky chars in bank 1 are not the generator\'s');
  cases++; if (A('cqSkyGo') !== SKY_ENTRY) fail(`cqSkyGo is $${A('cqSkyGo').toString(16)}, the generator's routine is at $${SKY_ENTRY.toString(16)}`);
  cases++; if (SKY_TEX.slice(0, 32).some(v => v !== 2) || SKY_TEX.slice(32).some(v => v !== 0)) fail('the sky texture is not blue over black'); }
const SC = A('secColor'), H = c => M[0x200 + c], s8 = v => (v << 24) >> 24, NS = M[A('mapAsm__numSectors')];
const centre = s => { const base = M[A('secBaseLo') + s] | M[A('secBaseHi') + s] << 8, n = M[A('secNumVerts') + s]; let x = 0, y = 0; for (let k = 0; k < n; k++) { const v = M[A('slotVert') + base + k]; x += s8(M[A('vertX') + v]); y += s8(M[A('vertY') + v]); } return [x / n, y / n, n]; };
const putPose = (s, a) => { const [x, y] = centre(s); for (const [v, lo] of [[x, '_playerx'], [y, '_playery']]) { const q = Math.round(v * 256) & 0xffff; M[A(lo)] = q & 255; M[A(lo) + 1] = q >> 8; } M[A('_playerSector')] = s; const c = m.cpu; c.push(0xff); c.push(0xf9); c.a = a; c.pc = A('_setCameraAngle'); for (let i = 0; i < 1e5 && c.pc !== 0xfffa; i++) m.step(); };
const hasSky = s => s >= 0 && (M[SC + s] === 2 || M[SC + s] === 3);
const saveC = Array.from({ length: 64 }, (_, i) => M[SC + i]), setAll = v => { for (let i = 0; i < 64; i++) M[SC + i] = v; };
// the frame, checked: returns the counts (sky pixels checked that are blue, pixels checked that must be black, pairs of a window skipped)
const check = label => { const back = render(), ang = M[A('_playera')]; let blue = 0, black = 0, skipped = 0, wrong = 0;
  for (let c = 0; c < 80; c++) { const p = c >> 1, h = H(c); if (own[c] < 0) { skipped++; continue; } if (M[0x336 + p] < 21) { skipped++; continue; }      // (no wall drawn there, or a pair of a window: its own test)
    const sky = hasSky(own[c]);      // (each column has the sky of the sector of its own wall: the byte of the pair has a bit a column)
    for (let rr = 0; rr < 40; rr++) { const d = 39 - rr; if (d < h) continue; const want = sky ? SKY_TEX[SKY_PROFILE[(5 * (ang & 31) + SKY_COLOFF[c]) % 160] + rr] : 0, got = pixel(back, c, rr);
      if (want === 2) blue++; else black++;
      if (got !== want) { wrong++; fail(`${label}: column ${c} (sector ${own[c]}, pair ${sky ? 'with' : 'without'} the sky) row ${rr} (h ${h}): pixel ${got}, ${want} wanted`); } } }
  cases++; return { blue, black, skipped, wrong }; };
// 2. one sector with the skybox, seen from every sector
let mixed = 0, seenSky = 0, seenBlack = 0, withOther = 0;
for (let x = 0; x < NS; x++) { if (centre(x)[2] < 3) continue; setAll(0); M[SC + x] = x % 2 ? 2 : 3;
  for (let s = 0; s < NS; s++) { if (centre(s)[2] < 3) continue; for (const a of [0, 16, 32, 48]) { putPose(s, a); const q = check(`the sector ${x} has the skybox, seen from sector ${s} at angle ${a}`); seenSky += q.blue; seenBlack += q.black; if (s !== x && q.blue) withOther++; if (q.blue && q.black) mixed++; } } }
cases++; if (!seenSky || !seenBlack) fail(`the views had no sky (${seenSky}) or no wall of a sector without it (${seenBlack}) to check`);
cases++; if (!withOther) fail('no view from another sector showed the sky of the sector with the skybox');
cases++; if (!mixed) fail('no view showed the sky over the walls of one sector and none over the walls of another');
// 3. every sector with the skybox, at several angles; the turn
let sky3 = 0; setAll(3);
const look = (s, a) => { putPose(s, a); const back = render(); return Array.from({ length: 80 }, (_, c) => { let k = 0; while (k < 40 && pixel(back, c, k) === 2) k++; return k; }); };
const poses = []; for (let s = 0; s < NS; s++) if (centre(s)[2] >= 3) for (let a = 0; a < 64; a += 8) { putPose(s, a); render(); let n = 0; for (let c = 0; c < 80; c++) n += Math.max(0, Math.min(40, 40 - H(c))); poses.push({ s, a, n }); }
poses.sort((p, q) => q.n - p.n); const best = poses[0];
for (const da of [0, 1, 2, 3, 4, 5, 6, 7]) { putPose(best.s, (best.a + da) & 63); const q = check(`all sectors with the skybox, sector ${best.s} angle ${(best.a + da) & 63}`); sky3 += q.blue; }
cases++; if (!sky3) fail('the best view had no blue sky pixel');
{ const H2 = a => { putPose(best.s, a & 63); render(); return Array.from({ length: 80 }, (_, c) => Math.min(40, H(c))); };
  const bestShift = (x, y) => { let b = 0, bs = 1e9; for (let k = -16; k <= 16; k++) { let s = 0; for (let c = 16; c < 64; c++) s += Math.abs(y[c] - x[c + k]); if (s < bs - 1e-9) { bs = s; b = k; } } return b; };
  const ws = [2, 3, 4].map(da => bestShift(H2(best.a), H2(best.a + da)));
  const ms = [2, 3, 4].map(da => { const p = c => SKY_PROFILE[(5 * (best.a & 31) + SKY_COLOFF[c]) % 160], q = c => SKY_PROFILE[(5 * ((best.a + da) & 31) + SKY_COLOFF[c]) % 160]; let b = 0, bs = 1e9; for (let k = -16; k <= 16; k++) { let s = 0; for (let c = 16; c < 64; c++) s += Math.abs(q(c) - p(c + k)); if (s < bs - 1e-9) { bs = s; b = k; } } return b; });
  cases++; if (!(ws.every(w => w > 0) && ms.every(k => k > 0))) fail(`turning right by 2, 3, 4 angles: the walls moved left by ${ws} columns, the mountains by ${ms} (all should be positive)`); }
// 4. the scheme 0 everywhere: no blue, also right after frames with the sky (two frames: the buffers alternate)
{ let blue = 0; setAll(0); for (let i = 0; i < 2; i++) { putPose(best.s, best.a); const q = check('the scheme 0 everywhere, after the sky'); blue += q.blue; cases++; } if (blue) fail('the sky stayed in the picture after the schemes went back to 0'); }
// 5. no wall at all: every pair marked, or none
{ const SKYON = 0x2a1; for (const marked of [true, false]) { setAll(0); putPose(best.s, best.a); render(); for (let c = 0; c < 80; c++) M[0x200 + c] = 0; for (let p = 0; p < 40; p++) M[0x336 + p] = marked ? 0xfc : 0xff; M[SKYON] = 1;
    const back = M[A('cqBack')], cpu = m.cpu; cpu.push(0xff); cpu.push(0xf9); cpu.pc = A('_cq_present'); for (let i = 0; i < 5e6 && cpu.pc !== 0xfffa; i++) m.step(); if (cpu.pc !== 0xfffa) throw new Error('no return from the pass');
    const ang = M[A('_playera')]; let wrong = 0; for (let c = 0; c < 80; c++) for (let rr = 0; rr < 40; rr++) { const want = marked ? SKY_TEX[SKY_PROFILE[(5 * (ang & 31) + SKY_COLOFF[c]) % 160] + rr] : 0; if (pixel(back, c, rr) !== want) { wrong++; if (wrong < 3) fail(`no wall, ${marked ? '' : 'not '}marked: column ${c} row ${rr}: pixel ${pixel(back, c, rr)}, ${want} wanted`); } }
    cases++; if (wrong) fail(`no wall, ${marked ? '' : 'not '}marked: ${wrong} wrong pixels`); for (let p = 0; p < 40; p++) M[0x336 + p] = 0xff; } }
for (let i = 0; i < 64; i++) M[SC + i] = saveC[i];
console.log(`${bad ? 'FAIL' : 'PASS'}: ${cases} cases (the tables in bank 1; one sector with the skybox seen from every sector: ${seenSky} blue pixels above its walls, ${seenBlack} black ones above the others', ${mixed} views with both; all sectors at 8 angles; the turn; the scheme 0; no wall), ${bad} wrong`);
process.exit(bad ? 1 : 0);

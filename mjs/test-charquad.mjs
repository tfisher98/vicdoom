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
const HR = process.env.HALFRES === '1', HK = HR ? 1.25 : 1;      // HALFRES: heights are 1.25 times the original's (a wall at the plane is 4 view heights: 320 rows of 80, the original's 256 of 64)
if (mode === 'frames' && HR) {
  // HALFRES: the bands' pages in bank 1 (the CPU's view with CR = $7e) against the model (tools/hrcheck.mjs); the transparent objects are not drawn yet
  const { verifyHR } = await import('./tools/hrcheck.mjs');
  const S = JSON.parse(readFileSync(`${img}/syms.json`, 'utf8'));
  const { hrtypecol, hrpgcol, TEXPAGES } = await import('./generators/charhalf.mjs'); const TYPECOL = hrtypecol(), PGCOL = hrpgcol(), pgCol = hi => PGCOL[hi >> 2];
  const cps = (process.env.CPS ?? '520,550,600,640,700,720,750').split(',').map(Number);
  const r = await runScenario(d64, img, { ...SCENARIOS.level1, name: 'cq1', hits: Math.max(...cps) + 2, checkpoints: cps, extraMem: [[0, 0x10000], [0x4000, 0xc000, 0x7e], [0x0400, 0x3c00, 0x7e]] });
  let verified = 0, colourPairs = 0;
  for (const hit of cps) {
    const m = Uint8Array.from(r.checkpoints[hit]?.mem_0 ?? []), m1 = Uint8Array.from(r.checkpoints[hit]?.mem_4000_7e ?? []), m1lo = Uint8Array.from(r.checkpoints[hit]?.mem_400_7e ?? []);
    if (m.length !== 65536 || m1.length !== 0xc000) { fails.push(`no memory image at frame ${hit}`); continue; }
    // the transparent objects of the frame: replay the frame in the emulator and take the calls of _drawColumnTransparent (their arguments come from the objects and the player, which the dump has)
    const { CPU } = await import('./tools/emu.mjs'); const rm = Uint8Array.from(m), cpu = new CPU(rm), calls = [];
    const rb1 = new Uint8Array(65536); rb1.set(m1, 0x4000); rb1.set(m1lo, 0x0400); let rcr = 0x0e;      // bank 1 modelled (CR bit 6 at $ff00): the pass's stores must not land in the game's code
    cpu.rd = q => { q &= 0xffff; return q === 0xff00 ? rcr : (rcr & 0x40) && (q >= 0x4000 ? (q < 0xd800 || q >= 0xdc00) : q >= 0x0400) ? rb1[q] : rm[q]; };
    cpu.wr = (q, w) => { q &= 0xffff; w &= 255; if (q === 0xff00) rcr = w; else if (q === 0xff01) rcr = 0x3e; else if (q === 0xff02) rcr = 0x7e; else if ((rcr & 0x40) && (q >= 0x4000 ? (q < 0xd800 || q >= 0xdc00) : q >= 0x0400)) rb1[q] = w; else rm[q] = w; };
    cpu.sp = 0xee; cpu.push(0x02); cpu.push(0xff); cpu.pc = S._displayRenderFrame;
    cpu.run([0x0300], 5e7, c => { if (c.pc === S._drawColumnTransparent && rm[S.cqObjCol] !== TYPECOL[rm[S.dobType]]) fails.push(`frame ${hit}: object type ${rm[S.dobType]} is drawn with the cell ${rm[S.cqObjCol]}`);
      if (c.pc === S._drawColumnTransparent) calls.push({ x: (((rm[S.dct_curX] << 24) >> 24) + 40), h: c.a, tex: rm[S.dct_texIndex], ti: rm[S.dct_texI], sy: rm[S.dct_texYStart], ht: rm[S.dct_texYEnd], curY: rm[S.dct_curY] | rm[S.dct_curY + 1] << 8 }); });
    if (Array.from({ length: 80 }, (_, x) => rm[S.cqH + x] !== m[S.cqH + x]).some(Boolean)) { console.log(`frame ${hit}: the replay's column heights differ from the dump's (a monster in view moved after the render): not checked`); continue; }
    verified++;
    const v = await verifyHR(m, m1, S, img, calls);
    console.log(`frame ${hit}: buffer ${v.base}, ${v.bad} of ${40 * 40} cells differ, ${v.heights.filter(h => h > 0).length} columns with a wall, ${calls.length} transparent object columns`);
    if (v.bad) fails.push(`frame ${hit}: ${v.bad} cells differ from the model (bands ${v.bands}; pairs ${v.pairs}) ${v.diffs.join('; ')}`);
    {      // the colour of the pairs: the colour of the texture of the right column, the left's where the right has no wall (objects over a pair: its own, not checked)
      const drawn = rm[S.cqShow], objPairs = new Set(calls.map(c => c.x >> 1)), col = x => pgCol(rm[S.cqPHI + x]); let n = 0, bad = 0;
      for (let i = 0; i < 40; i++) {
        if (objPairs.has(i)) continue;
        const want = rm[S.cqH + 2 * i + 1] > 0 && col(2 * i + 1) > 8 ? col(2 * i + 1) : rm[S.cqH + 2 * i] > 0 && col(2 * i) > 8 ? col(2 * i) : 0x08;
        n++; if (want > 8) colourPairs++;      // (the right column's colour, else the left's: a colourless texture has none; with neither the cell stays: not checked)
        if (rm[0xd800 + drawn + i] !== want) { bad++; if (bad < 4) console.log(`  pair ${i}: cell ${rm[0xd800 + drawn + i]}, wanted ${want}`); }
      }
      console.log(`frame ${hit}: colour cells of the buffer drawn (${drawn}): ${n} pairs checked, ${bad} wrong`);
      if (bad) fails.push(`frame ${hit}: ${bad} of ${n} pairs have another colour than their texture's`); 
    }
    if (v.bad && process.env.HRCALLS) console.log(calls.map(c => `${c.x}:h${c.h}:t${c.tex}.${c.ti}:y${c.sy}+${c.ht}:c${c.curY}`).join(' '));
    if (v.bad && calls.length) {      // which call: each one alone on the wall codes, asm against model
      const { CPU } = await import('./tools/emu.mjs'); const { overlayColumnHR } = await import('./tools/hrcheck.mjs'); const { BAND_PAGE, NB } = await import('./generators/charhalf.mjs');
      calls.forEach((c, k) => {
        const mm = Uint8Array.from(m), b1 = new Uint8Array(65536); b1.set(m1, 0x4000); b1.set(m1lo, 0x0400); let cr = 0x0e; const cpu = new CPU(mm);
        cpu.rd = q => { q &= 0xffff; return q === 0xff00 ? cr : (cr & 0x40) && (q >= 0x4000 ? (q < 0xd800 || q >= 0xdc00) : q >= 0x0400) ? b1[q] : mm[q]; };
        cpu.wr = (q, w) => { q &= 0xffff; w &= 255; if (q === 0xff00) cr = w; else if (q === 0xff01) cr = 0x3e; else if (q === 0xff02) cr = 0x7e; else if ((cr & 0x40) && (q >= 0x4000 ? (q < 0xd800 || q >= 0xdc00) : q >= 0x0400)) b1[q] = w; else mm[q] = w; };
        mm[S.cqBack] = v.base; for (let j = 0; j < NB; j++) b1.set(v.codes0[j], BAND_PAGE[j] + v.base);
        mm[S.dct_curX] = (c.x - 40) & 255; mm[S.dct_texIndex] = c.tex; mm[S.dct_texI] = c.ti; mm[S.dct_texYStart] = c.sy; mm[S.dct_texYEnd] = c.ht; mm[S.dct_curY] = c.curY & 255; mm[S.dct_curY + 1] = c.curY >> 8;
        cpu.sp = 0xee; cpu.push(0x02); cpu.push(0xff); cpu.pc = S._drawColumnTransparent; cpu.a = c.h; cpu.run([0x0300], 5e7); cpu.sp = 0xee; cpu.push(0x02); cpu.push(0xff); cpu.pc = S.cqoFlush; cpu.run([0x0300], 5e7);
        const cd = v.codes0.map(r => Uint8Array.from(r)); overlayColumnHR(cd, c); let n = 0; for (let j = 0; j < NB; j++) for (let i = 0; i < 40; i++) if (b1[BAND_PAGE[j] + v.base + i] !== cd[j][i]) n++;
        if (n) console.log('  call', k, JSON.stringify(c), n, 'cells differ');
      });
    }
    if (!v.heights.some(h => h > 0)) fails.push(`frame ${hit}: no wall in the view`);
  }
  if (verified < 4 || !colourPairs) fails.push(`only ${verified} of ${cps.length} frames could be checked (${colourPairs} coloured pairs)`);
  // _drawColumnTransparent against the model: 80 columns with random pieces (texture, piece rows, h from 1 to 255 -- the rows cut off by the window above 40 too -- step = curY / 16) over the first frame's
  // buffer, run in the emulator with bank 1 modelled (CR bit 6 at $ff00); the pages afterwards must equal the model's
  {
    const { CPU } = await import('./tools/emu.mjs');
    const { overlayColumnHR } = await import('./tools/hrcheck.mjs');
    const { BAND_PAGE, NB } = await import('./generators/charhalf.mjs');
    const m0 = Uint8Array.from(r.checkpoints[cps[0]].mem_0), m1 = new Uint8Array(65536); m1.set(r.checkpoints[cps[0]].mem_4000_7e, 0x4000); m1.set(r.checkpoints[cps[0]].mem_400_7e ?? [], 0x0400);
    let cr = 0x0e; const cpu = new CPU(m0);
    cpu.rd = a => { a &= 0xffff; return a === 0xff00 ? cr : (cr & 0x40) && (a >= 0x4000 ? (a < 0xd800 || a >= 0xdc00) : a >= 0x0400) ? m1[a] : m0[a]; };
    cpu.wr = (a, v) => { a &= 0xffff; v &= 255; if (a === 0xff00) cr = v; else if (a === 0xff01) cr = 0x3e; else if (a === 0xff02) cr = 0x7e; else if ((cr & 0x40) && (a >= 0x4000 ? (a < 0xd800 || a >= 0xdc00) : a >= 0x0400)) m1[a] = v; else m0[a] = v; };
    const goHits = []; const trace = []; const call = (pc, aa) => { cpu.sp = 0xee; cpu.push(0x02); cpu.push(0xff); cpu.pc = pc; cpu.a = aa ?? 0; trace.length = 0; try { cpu.run([0x0300], 5e7, c => { trace.push(c.pc); if (trace.length > 60) trace.shift(); if (c.pc === S.cqod_go) goHits.push({ cell: m0[S.cqCOL], k0: c.x, k1: m0[S.cqoK1], v: m0[S.cqoV], ra: m0[S.cqRA], rb: m0[S.cqRB], ht: m0[S.cqoHt], hh: m0[S.cqoH] }); }); } catch (e) { console.log('call failed:', e.message, 'trace', trace.map(p => p.toString(16)).join(' '), 'start', pc.toString(16), 'A', aa); throw e; } };
    m0[S.cqBack] = 0;     // the code draws into columns 0..39
    const codes = Array.from({ length: NB }, (_, j) => Array.from(m1.subarray(BAND_PAGE[j], BAND_PAGE[j] + 40)));
    let seed = 12345; const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
    const { OBJ_TYPES, objTex, objHalf, objHt, objW, OBJPAGES, COLOFF: CO, BLANK } = await import('./generators/charhalf.mjs'); const { objColumn, setColumn, initModel } = await import('./tools/hrcheck.mjs'); await initModel(img);
    // the object sets (textures 26..33) and the blank column as the boot made them
    let setBad = 0; for (let s = 0; s < 8; s++) for (let c = 0; c < 16; c++) { const want = setColumn(s, c), at = OBJPAGES[26 + s] + CO[c]; for (let i = 0; i < 51; i++) if (m1[at + i] !== want[i]) setBad++; }
    for (let i = 0; i < 51; i++) if (m1[BLANK + i] !== 0) setBad++;
    console.log(`object sets: ${setBad} bytes differ from the model`); if (setBad) fails.push(`the object sets: ${setBad} bytes differ from the model`);
    // 120 objects: a type (the pieces' halves, heights and the full one), a height 1..255, 1 to 9 consecutive columns (now and then one left out: a lone column), each column a call, the flush at the end of the object
    let cn = 0, cbad = 0, msplit = 0xff; const mlist = [], mcells = Array.from({ length: 80 }, () => [0x08, 0x0a, 0x0c, 0x0d, 0x0b, 0x09][rnd(6)]);      // the cells as the walls left them: $08 none, else a colour
    for (let q = 0; q < 80; q++) m0[0xd800 + q] = mcells[q]; m0[S.cqSplitB] = 0xff; m0[S.cqClN] = 0;
    for (let k = 0; k < 120; k++) {
      const ty = OBJ_TYPES[rnd(OBJ_TYPES.length)], oc = hrtypecol()[ty], h = 1 + rnd(255), tex = objTex(ty), sy = objHalf(ty), ht = objHt(ty), w = objW(ty) || 16;
      let x = rnd(80); const n = 1 + rnd(9); m0[S.cqObjCol] = oc; m0[S.cqObjC7] = oc & 7; goHits.length = 0;
      for (let j = 0; j < n && x < 80; j++, x++) {
        if (j > 0 && rnd(6) === 0) continue;
        const a = { x, h, tex, ti: rnd(w), sy, ht };
        m0[S.dct_curX] = (a.x - 40) & 255; m0[S.dct_texIndex] = a.tex; m0[S.dct_texI] = a.ti; m0[S.dct_texYStart] = sy; m0[S.dct_texYEnd] = ht;
        call(S._drawColumnTransparent, h); overlayColumnHR(codes, a);
      }
      call(S.cqoFlush);
      for (const hh of goHits) {      // the model of the clash rule (asm/charhalf.asm cqoDraw, cqClash): no colour yet: the object's; the same: nothing; else the pair and colour to the list, the split the band of the top; the list full: the object's colour in A
        cn++; if (oc === 0xff || Math.min(hh.ra, hh.rb) === 0xff) continue; const cur = mcells[hh.cell] & 7;      // (nothing lit in the pair: the cell stays)
        const off = ((16 - hh.ht + Math.min(hh.ra, hh.rb)) * hh.hh + 8) >> 5, vis = hh.v === 2 || off <= hh.k1;      // (a clash whose first lit row is below the last row drawn shows nothing: neither listed nor stored)
        if (cur === 0) mcells[hh.cell] = oc; else if (cur === (oc & 7)) { } else if (mlist.length >= 32) mcells[hh.cell] = oc; else if (!vis) { } else if (mlist.length < 32) { mlist.push([hh.cell, oc]); } else mcells[hh.cell] = oc;
      }
    }
    for (let q = 0; q < 80; q++) if (m0[0xd800 + q] !== mcells[q]) cbad++;
    if (m0[S.cqClN] !== mlist.length) cbad++;
    mlist.forEach(([cell, c], i) => { if (m0[S.cqClP + i] !== cell || m0[S.cqClC + i] !== c) cbad++; });
    console.log(`clashes: ${mlist.length} listed, split at band ${m0[S.cqSplitB] === 0xff ? 'none' : m0[S.cqSplitB]}`);
    let bad = 0; for (let j = 0; j < NB; j++) for (let i = 0; i < 40; i++) if (m1[BAND_PAGE[j] + i] !== codes[j][i]) bad++;
    console.log(`drawColumnTransparent: 120 random objects, ${bad} cells differ from the model`);
    if (bad) fails.push(`drawColumnTransparent: ${bad} cells differ from the model`);
    console.log(`object colours: ${cn} pair draws, ${cbad} without the object's colour in the cell`);
    if (cbad || !cn) fails.push(`object colours: ${cbad} of ${cn} pair draws left another colour in the cell`);
    // the split's band: a single column of an object on blank bands, over a cell of another colour: the band the clash records is the topmost band the column changed (the model's), none if it changed none
    {
      let sn = 0, sbad = 0, none = 0;
      for (let k = 0; k < 400; k++) {
        const ty = OBJ_TYPES[rnd(OBJ_TYPES.length)], oc = hrtypecol()[ty]; if (oc === 0xff || ty === 26) continue;      // (the full-height sheet, type 26: its top row is taken as lit, not tabled)
        const h = 8 + rnd(248), tex = objTex(ty), sy = objHalf(ty), ht = objHt(ty), w = objW(ty) || 16, x = rnd(80), a = { x, h, tex, ti: rnd(w), sy, ht };
        for (let j = 0; j < NB; j++) { m1.fill(0, BAND_PAGE[j], BAND_PAGE[j] + 40); for (let i = 0; i < 40; i++) codes[j][i] = 0; }
        for (let q = 0; q < 80; q++) m0[0xd800 + q] = 0x08; m0[0xd800 + (x >> 1)] = 8 | ((oc & 7) ^ 1 || 2);
        m0[S.cqObjCol] = oc; m0[S.cqObjC7] = oc & 7; m0[S.cqSplitB] = 0xff; m0[S.cqClN] = 0;
        m0[S.dct_curX] = (a.x - 40) & 255; m0[S.dct_texIndex] = a.tex; m0[S.dct_texI] = a.ti; m0[S.dct_texYStart] = sy; m0[S.dct_texYEnd] = ht;
        call(S._drawColumnTransparent, h); overlayColumnHR(codes, a); call(S.cqoFlush);
        let top = 0xff; for (let j = NB - 1; j >= 0; j--) if (codes[j][x >> 1] !== 0) top = j;
        sn++; if (top === 0xff) none++;
        if (m0[S.cqSplitB] !== top || m0[S.cqClN] !== (top === 0xff ? 0 : 1)) { sbad++; if (sbad < 6) console.log(`  split: type ${ty} h ${h} column ${x} piece ${sy}/${ht}: band ${m0[S.cqSplitB]} (${m0[S.cqClN]} listed), the model's top band ${top}`); }
      }
      console.log(`split band: ${sn} single columns (${none} with nothing lit), ${sbad} with another band than the topmost lit`);
      if (sbad || sn < 100) fails.push(`split band: ${sbad} of ${sn} columns differ from the topmost lit band`);
    }
    {      // the pass (_cq_present) on made-up columns, both buffers: the demons' textures (14-16) among others, a quarter of the columns empty: each pair's cell is its right column's texture's colour, the left's if the right is empty
      const { COLOFF: CO2 } = await import('./generators/charhalf.mjs'); let wn = 0, wbad = 0;
      for (const b of [0, 40]) {
        m0[S.cqBack] = b; const tx = [], hs = [];
        for (let x = 0; x < 80; x++) {
          const tex = [3, 14, 15, 16, 17, 2, 14, 0][rnd(8)], at = TEXPAGES[tex] + CO2[rnd(16)];
          tx[x] = tex; hs[x] = rnd(4) === 0 ? 0 : 10 + rnd(20); m0[S.cqH + x] = hs[x]; m0[S.cqPHI + x] = at >> 8; m0[S.cqPLO + x] = at & 255;
        }
        for (let q = 0; q < 80; q++) m0[0xd800 + q] = 0x55;
        m0[S._numTransparent] = 0; m0[S.cqSplitB] = 0xff; m0[S.cqClN] = 0;      // (no object of the dump's frame is drawn over the cells)
        call(S._cq_present);
        for (let i = 0; i < 40; i++) {
          const pc = t => PGCOL[TEXPAGES[t] >> 10]; wn++;
          const w = hs[2 * i + 1] > 0 && pc(tx[2 * i + 1]) > 8 ? pc(tx[2 * i + 1]) : hs[2 * i] > 0 && pc(tx[2 * i]) > 8 ? pc(tx[2 * i]) : 0x08, want = tx[2 * i + 1], got = m0[0xd800 + b + i]; if (got !== w) { wbad++; if (wbad < 4) console.log(`  buffer ${b}, pair ${i}: cell ${got}, wanted ${w} (texture ${want})`); }
        }
      }
      console.log(`wall colours (the pass): ${wn} pairs, ${wbad} wrong`);
      if (wbad || !wn) fails.push(`wall colours: ${wbad} of ${wn} pairs wrong`);
    }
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
      if (c.pc === S.dob_cols) fo = { flip: rm[S.dobFlip], u: rm[S.dobU + 1], ti: [] };
      if (c.pc === S._drawColumn && fo?.flip) fo.ti.push(rm[S.dc_texI]);
      if (c.pc === S.dob_ret && fo?.flip) { const d = fo.ti.some((x, i) => i && x > fo.ti[i - 1]); if (fo.ti.length && (fo.ti[0] !== fo.u || d)) fails.push(`frame ${hit}: a flipped object's texture columns ${fo.ti.join(',')} (start ${fo.u})`); fo = null; }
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
    { at: [0x18, 0xf3, 0xa2, 0x08, 0x07], check: H => (H[24] < 6 * HK || H[24] > 10 * HK) ? `column 24 has h=${H[24]} between ${H[23]} and ${H[25]}` : null },
    // a fourth (sector 19, x $2777, y $dca9, angle $23; a user's snapshot): the wall on the left ends at column 19 and the door after it at 39; the last interval of a wall was interpolated to a U clamped at
    // t = 255, a line too flat, so the last texture columns came out one short and the columns beyond the end held that: the wall's column 10 on 4 screen columns, the door's 14 on 3. Now 10 10 11, the door's first column, and 14 15 and the next wall's first.
    { at: [0x77, 0x27, 0xa9, 0xdc, 0x23], sec: 0x13, check: (H, PLO, PHI) => { const c = i => PHI[i] * 256 + PLO[i]; return (c(16) === c(17) && c(17) === c(18) || c(17) === c(18) && c(18) === c(19) || c(36) === c(37) && c(37) === c(38) || c(37) === c(38) && c(38) === c(39)) ? `the last texture columns repeat three times: ${[16, 17, 18, 19, 36, 37, 38, 39].map(i => c(i).toString(16)).join(' ')}` : null; } },
    // a fifth (sector 17, x $13fc, y $f27e, angle $3b; a user's snapshot): the near wall on the left ends at column 34, its ray past the end at column 34; the distant wall that starts at 35 is what that column
    // sees (the column was the near wall's last one, h = 32, a column of the wall in front of the distance). The far vertex is at column 34.6 (the column's centre 34.5 is left of it, a tie within 0.1): the column belongs to the near wall's span, the span is the truth, whichever way the rounding goes.
    { at: [0xfc, 0x13, 0x7e, 0xf2, 0x3b], sec: 17, check: H => (Math.abs(H[34] - H[33]) > 1 && Math.abs(H[34] - H[35]) > 1) ? `column 34 has h=${H[34]}, neither the near wall's (${H[33]}) nor the distant one's (${H[35]})` : null },
    // a sixth, in LEVEL 4 (sector 10, x $1e3d, y $db71, angle 2; a user's snapshot): the alcove sector 9 north of the room is seen through a portal of columns -7..16; the wall edge before the portal had drawn nothing for its
    // last column (the ray misses it), and that column went on to the portal and so to the sector behind it, 8, whose first edge starts one column right of it: ffeis found no edge covering the span's first
    // column and dropped the sector: 14 columns (33-46) had no wall. The first edge to the right of the column facing the camera is now taken (hsFfX).
    { level: 4, at: [0x3d, 0x1e, 0x71, 0xdb, 0x02], sec: 10, check: H => { const none = H.map((h, i) => h === 0 ? i : -1).filter(i => i >= 0); return none.length ? `columns ${none.join(' ')} have no wall: ${H.join(' ')}` : null; } },
    // a seventh, in LEVEL 2 (sector 45, x $ee35, y $fd88, angle 51; a user's snapshot, glitch.bin): the wall receding to the right (edge 57, columns 26-29) has its vanishing point at the span's last column: the ray there is parallel to it (denom = 0), and the loop ended the wall
    // there: column 29 stayed empty, black between the wall (h = 14) and the far wall (12). A ray parallel to the wall or past it is the wall's end: t = 255 (hwVanish).
    { level: 2, at: [0x35, 0xee, 0x88, 0xfd, 51], sec: 45, check: H => { const none = H.map((h, i) => h === 0 ? i : -1).filter(i => i >= 0); return none.length ? `columns ${none.join(' ')} have no wall: ${H.slice(22, 36).join(' ')}` : null; } }];
  for (const p of poses) {
    const [x0, x1, y0, y1, ang] = p.at;
    const poke = { _playerx: [x0, x1], _playery: [y0, y1], _playera: ang, _playerSector: p.sec ?? 0x1d };
    // (a pose in level 4 is reached by the game's own level path, as the 'levels' scenario does: the level poked at frame 800, its first frames run, the player put at the pose at 950)
    const lv = SCENARIOS.levels, at = p.level ? 400 + (p.level - 2) * 200 + 150 : 430, cp = at + (p.level ? 6 : 3);      // (level L starts at 400 + 200 (L - 2))
    const sc = p.level ? { name: 'pose', hits: at + 10, events: [...lv.events.filter(e => e.at < at), { at, poke }], holds: lv.holds.slice(0, p.level - 1), checkpoints: [cp], extraMem: [[0, 0x10000]] }
      : { name: 'pose', hits: 440, events: [...SCENARIOS.level1.events, { at: 430, poke }], holds: [], checkpoints: [cp], extraMem: [[0, 0x10000]] };
    const r = await runScenario(d64, img, sc);
    const m = Uint8Array.from(r.checkpoints[cp]?.mem_0 ?? []);
    if (m.length !== 65536) { fails.push('no memory image'); continue; }
    const H = Array.from(m.subarray(S.cqH, S.cqH + 80)), PLO = Array.from(m.subarray(S.cqPLO, S.cqPLO + 80)), PHI = Array.from(m.subarray(S.cqPHI, S.cqPHI + 80)), e = p.check(H, PLO, PHI);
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

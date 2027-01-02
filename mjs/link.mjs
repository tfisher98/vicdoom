// link.mjs -- the linker: the memory map + the modules' asm  ->  one assembly  ->  the image files (build/img/) and the tables tests read (syms.json, vars.json, segments.json).
//
//   node mjs/link.mjs          the whole build's link step (build.mjs runs it, then packs the disk)
//
// This is THE build: the layout engine on, the four low-memory files merged into the main image, the original's drawing bug fixed. It no longer reproduces the cc65 build
// byte for byte (that check only existed to get the port running); tests/baseline/*.json, recorded from the original, say what behaviour must stay.
//   LAYOUT=0   the layout engine off (no zero-page promotion): to see what it does
//   MERGE=0    stackcode, sluts, lowcode and hicode stay disk files, loaded by the program at start-up (the original's arrangement; memory map: doom_c128_cc65.cfg)
//   MULTAB=static   the quarter-square multiply tables are built into HILUTS at build time instead of by the program (measured: -68 bytes of image, +938 packed: off)
//
// A module is mjs/asm/<name>.asm (project) or mjs/asm/rt/<name>.asm (runtime library), split into chunks at `!segment NAME` lines; `modules.json` is the link order.
import { readFileSync, existsSync, writeFileSync, mkdirSync, rmSync } from 'fs';
import { join, dirname, resolve } from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { assemble } from './tools/asm.mjs';
import { parseCfg, promoteZeroPage, loadcopyModule, planPlacement, applyPlacement, procBlocks } from './vendor/lest/tools/layout/index.mjs';
import { generate } from './generators/index.mjs';
import { overlayFrames } from './tools/overlay.mjs';
import { execFileSync } from 'child_process';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '..');
// LINK_BASE=1 is the engine's own child run: the unmodified layout, analysed before the engine rewrites anything (images in build/img-base)
const BASE = process.env.LINK_BASE === '1';
const LAYOUT = !BASE && process.env.LAYOUT !== '0';
const OVERLAY = !BASE && process.env.OVERLAY !== '0';       // overlay the static frames of functions that are never active together (tools/overlay.mjs)
// build options read by `!ifopt` in the asm
const BUILD_OPTS = { MULTAB: process.env.MULTAB ?? 'runtime', MERGE: process.env.MERGE ?? '1', BIGVIEW: process.env.BIGVIEW ?? '0', LINWALL: process.env.LINWALL ?? '0', CHARQUAD: process.env.CHARQUAD ?? '0', HALFRES: process.env.HALFRES ?? '0', TESTLEVEL: process.env.TESTLEVEL ?? '0', WINDOWS: process.env.WINDOWS ?? '1', FNB: process.env.FNB ?? '1', PACE: process.env.PACE ?? '1' }      // TESTLEVEL=1: the game starts on level 0, the windows' test level (levels-src/e1m0.mjs);
// the 3D view window, in the engine's units: BV_W columns (multicolour pixels) by BV_H rows; BIGVIEW=1 is 16x10 characters (64x80), the original 8x8 characters (32x64);
// CHARQUAD=1 is the whole screen as 80x48 quadrant pixels (asm/charquad.asm), with the BIGVIEW ray slope (1/32 a column) and the original height scale
const BIG = BUILD_OPTS.BIGVIEW === '1', CQ = BUILD_OPTS.CHARQUAD === '1';
if (BIG && CQ) throw new Error('BIGVIEW and CHARQUAD exclude each other');
if (CQ && BUILD_OPTS.MERGE !== '1') throw new Error('CHARQUAD needs the merged memory map (MERGE=1)');
BUILD_OPTS.TEXINT = CQ && BUILD_OPTS.LINWALL === '1' ? '1' : '0';     // derived: the texture column from anchors every 4 columns, not a division a column (display_geometry.asm)
const HR = BUILD_OPTS.HALFRES === '1';
BUILD_OPTS.NOHUD = CQ && !HR ? '1' : '0';       // derived: the quadrant display without HALFRES has no HUD (the HUD routines return at once)
if (HR && !(CQ && BUILD_OPTS.LINWALL === '1')) throw new Error('HALFRES needs CHARQUAD=1 and LINWALL=1');
BUILD_OPTS.TALL = BIG || HR ? '1' : '0';       // derived: the view is twice the height (BIGVIEW: bigger chars; HALFRES: 2-line pixels): heights are doubled, saturating at 255
BUILD_OPTS.SLOPE64 = BIG || CQ ? '1' : '0';       // derived: the ray slope is x4/64, a column step dy/32
// HALFRES=1: 40 bands of 4 raster lines, 2 pixel rows each: 80 rows (asm/charhalf.asm)
// (BV_H / BV_HH stay the original 48 / 24: drawLine and the automap place their window by them; the view's own height is HR_H / HR_HH)
const VIEW_EQUATES = HR ? { BV_W: 80, BV_HW: 40, BV_H: 48, BV_HH: 24, BV_COLS: 40, BV_ROWS: 40, BV_NEAR: 41, HR_H: 80, HR_HH: 40, BV_EYE: 39 } : CQ ? { BV_W: 80, BV_HW: 40, BV_H: 48, BV_HH: 24, BV_COLS: 40, BV_ROWS: 24, BV_NEAR: 33, BV_EYE: 40 }
  : BIG ? { BV_W: 64, BV_HW: 32, BV_H: 80, BV_HH: 40, BV_COLS: 16, BV_ROWS: 10, BV_NEAR: 65, BV_EYE: 32 } : { BV_W: 32, BV_HW: 16, BV_H: 64, BV_HH: 32, BV_COLS: 8, BV_ROWS: 8, BV_NEAR: 33, BV_EYE: 16 };
const IMG = join(HERE, BASE ? 'build/img-base' : process.env.BUILD_VARIANT ? `build/${process.env.BUILD_VARIANT}/img` : 'build/img');      // BUILD_VARIANT=name: a second build beside the first (build/name/), to compare or to try a layout
const CFG = BUILD_OPTS.MERGE === '1' ? join(HERE, 'layout/merged.cfg') : join(ROOT, 'doom_c128_cc65.cfg');
const hx = n => '$' + n.toString(16).padStart(4, '0');

// LEVEL1=<file>: level 1 is the block of mapAsm.asm between "; ---- begin include e1m1.s" and "; ---- end include"; the block is taken from <file> instead (what tools/leveled.html writes: the same tables). The file is read
// with the editor's library first and refused if it is not a level or has an error (a warning is printed): a level tried out that way does not touch asm/mapAsm.asm.
const moduleText = (name, p) => {
  const text = readFileSync(p, 'latin1');
  if (name !== 'mapAsm' || !process.env.LEVEL1) return text;
  const file = resolve(process.env.LEVEL1), LL = createRequire(import.meta.url)(join(HERE, 'tools/leveled/level.cjs')), lvl = readFileSync(file, 'utf8'), L = LL.parse(lvl);
  if (L.problems.length) throw new Error(`LEVEL1=${file} is not a level: ${L.problems.slice(0, 3).join('; ')}`);
  const found = LL.check(L).filter(f => f.sev !== 'info'), errs = found.filter(f => f.sev === 'error');
  for (const f of found) console.log(`LEVEL1 ${f.sev}: ${f.msg}`);
  if (errs.length) throw new Error(`LEVEL1=${file} has ${errs.length} error(s): ${errs[0].msg}`);
  const i = text.indexOf('!segment MAPDATA'), j = text.indexOf('; ---- end include'); if (i < 0 || j < i) throw new Error('level 1 block not found in mapAsm.asm');
  console.log(`LEVEL1: level 1 is ${file}: ${L.numSectors} sectors, ${L.numEdges} edges, ${L.numVerts} vertices, ${L.numObj} objects`);
  if (L.converted) console.log(`LEVEL1: the file has the older edgeTex (type in bits 7-6, property 5-3, texture 2-0): converted to type * 16 + appearance` + (L.notes.length ? ` (${L.notes.join('; ')})` : ''));
  return text.slice(0, i) + (L.converted ? LL.emit(L) : lvl).split('\r').join('') + text.slice(j);
};
// ---- modules ----
export function readModule(name) {
  const p = [join(HERE, 'asm', name + '.asm'), join(HERE, 'asm/rt', name + '.asm')].find(existsSync);
  if (!p) return null;
  const chunks = new Map();            // segment -> lines [{text, src}]
  let seg = 'CODE'; const order = ['CODE']; chunks.set('CODE', []);   // ca65's default segment
  // preprocessing, before the lines go anywhere:
  //   !ifopt NAME=value / !else / !endif   build options (BUILD_OPTS above)
  //   !gen <name>                          replaced by generators/index.mjs's lines for <name> (the math tables)
  const keep = []; const stack = [];
  moduleText(name, p).split(/\r?\n/).forEach((text, i) => {
    const t = text.trim(), src = `${name}:${i + 1}`;
    let om;
    if ((om = /^!ifopt\s+(\w+)=(\S+)/.exec(t))) { stack.push({ on: (BUILD_OPTS[om[1]] ?? '') === om[2] }); return; }
    if (/^!else\b/.test(t)) { const s = stack.at(-1); s.on = !s.on; return; }
    if (/^!endif\b/.test(t)) { stack.pop(); return; }
    if (!stack.every(s => s.on)) return;
    const gm = /^!gen\s+(\w+)/.exec(t);
    if (gm) { for (const g of generate(gm[1])) keep.push({ text: g, src: `gen:${gm[1]}` }); return; }
    keep.push({ text, src });
  });
  for (const { text, src } of keep) {
    const m = /^!segment\s+(\S+)/.exec(text);
    if (m) { seg = m[1]; if (!chunks.has(seg)) { chunks.set(seg, []); order.push(seg); } continue; }
    chunks.get(seg).push({ text, src });
  }
  return { name, path: p, chunks, order };
}

// ---- the layout: the memory map lays everything out ----
function layoutProgram(layout) {
  const cfg = parseCfg(CFG);
  const loadSegs = cfg.segments.filter(s => s.run && s.run !== s.load);      // stored in one area, run from another: copied at start-up
  const order = JSON.parse(readFileSync(join(HERE, 'modules.json'), 'utf8'));
  const mods = order.map(readModule);
  let lay = null;
  mods.forEach((m, i) => { if (!m) throw new Error(`no asm for module ${order[i]}`); });
  if (layout) {
    // FLOATING zero-page variables (layout/zpfloat.json, tools/zpfloat.mjs): the hand-assigned ones that are not indirect pointers (and are safe to move) become BSS variables, their bytes join the pool, and the engine
    // below places every variable by the profile (ZPFLOAT=0: they stay where the source puts them)
    const zfl = join(HERE, 'layout/zpfloat.json');
    if (process.env.ZPFLOAT !== '0' && existsSync(zfl)) {
      const free = [];
      for (const g of JSON.parse(readFileSync(zfl, 'utf8')).groups.filter(g => !process.env.ZPFLOAT_ONLY || process.env.ZPFLOAT_ONLY.split(',').includes(g.names[0]))) {      // ZPFLOAT_ONLY=a,b: only these (to find which one a failure is)
        const m = mods.find(x => x && x.name === g.module), zc = m?.chunks.get('ZEROPAGE'); if (!zc) throw new Error(`zpfloat: module ${g.module} has no ZEROPAGE chunk (${g.names[0]})`);
        const all = [...g.names, ...g.derived.map(d => d.name)];
        if (g.module === 'zeropage') for (const n of all) { const i = zc.findIndex(l => new RegExp('^' + n + '\\s*=\\s*\\$').test(l.text.trim())); if (i < 0) throw new Error(`zpfloat: no equate for ${n}`); zc.splice(i, 1); }
        else { const i = zc.findIndex(l => l.text.trim() === g.names[0] + ':'); if (i < 0 || !/^!res\s+\d+/.test(zc[i + 1]?.text.trim() ?? '')) throw new Error(`zpfloat: no ${g.names[0]}: / !res in ${g.module}`); zc.splice(i, 2, { text: `\t!res ${g.size}\t; (${g.names[0]} floats: the bytes after it keep their addresses)`, src: 'zpfloat' }); }
        const bss = m.chunks.get('BSS') ?? (m.order.push('BSS'), m.chunks.set('BSS', []).get('BSS'));
        for (const n of g.names) bss.push({ text: n + ':', src: 'zpfloat' });
        bss.push({ text: `	!fill ${g.size}, 0`, src: 'zpfloat' });
        for (const d of g.derived) bss.push({ text: `${d.name} = ${g.names[0]} + ${d.off}`, src: 'zpfloat' });
        for (const n of g.names) { const r = layout.rows.find(x => x.name === n); if (!r) throw new Error(`zpfloat: no classification row for ${n}`); r.verdict = 'MOVE'; r.seg = 'BSS'; }
        for (let i = 0; i < g.size; i++) free.push(g.addr + i);
      }
      layout.zp = { ...layout.zp, pool: [...new Set([...layout.zp.pool, ...free])].sort((x, y) => x - y) };
    }
    lay = promoteZeroPage(mods, layout.rows, layout.zp, layout.opts); mods.push(lay.extra);
  }
  let ovl = null;
  if (OVERLAY) {                                                         // after the promotion: what is left in the BSS is overlaid
    execFileSync(process.execPath, [join(HERE, 'tools/survey.mjs')], { stdio: 'pipe' });
    const graph = new Map(JSON.parse(readFileSync(join(HERE, 'build/survey.json'), 'utf8')).map(f => [f.name, { kind: f.kind, calls: f.calls }]));
    ovl = overlayFrames(mods, graph); mods.push(ovl.extra);
  }
  let plc = null;
  if (layout && HR && process.env.PLACE !== '0') {       // placement under the constraints of layout/place.json (the library's planPlacement): the modules whose code may run under the KERNAL ROM go to the regions there
    const rules = JSON.parse(readFileSync(process.env.PLACEFILE ? join(ROOT, process.env.PLACEFILE) : join(HERE, 'layout/place.json'), 'utf8'));
    const base = new Map(JSON.parse(readFileSync(join(HERE, 'build/img-base/chunks.json'), 'utf8')).map(c => [c.id, c.end - c.start]));      // the sizes of the unmodified link (the layout engine only shrinks them)
    const regions = rules.regions.map(n => { const s = cfg.segments.find(x => x.name === n), a = cfg.memory.find(x => x.name === s?.load); if (!a) throw new Error(`place.json: region ${n} is not a segment of the memory map`); return { name: n, capacity: a.size }; });
    const bySrc = new Map(); for (const [, len, where] of JSON.parse(readFileSync(join(HERE, 'build/img-base/lines.json'), 'utf8'))) bySrc.set(where, (bySrc.get(where) ?? 0) + len);      // bytes per source line, same link
    const pieces = [];
    for (const m of mods) {
      const lines = m.chunks.get('CODE'); if (!lines?.length) continue;
      if (rules.modules?.includes(m.name)) pieces.push({ id: m.name + ':CODE', size: base.get(m.name + ':CODE') ?? 0, allow: rules.regions });
      for (const b of procBlocks(lines)) if (rules.procs?.[m.name]?.includes(b.name)) pieces.push({ id: `${m.name}:CODE:${b.name}`, size: lines.slice(b.from, b.to + 1).reduce((s, l) => s + (bySrc.get(l.src) ?? 0), 0), allow: rules.regions });
    }
    const plan = planPlacement({ pieces, regions, slack: rules.slack ?? 0 });
    plc = { moved: applyPlacement(mods, plan.assign), plan };
  }
  if (loadSegs.length) mods.push(loadcopyModule(loadSegs));
  const lines = [], todo = [];
  for (const [k, v] of Object.entries(VIEW_EQUATES)) lines.push({ text: `${k} = ${v}`, src: 'link' });
  const eqf = join(HERE, 'asm/rt/_equates.asm');
  if (existsSync(eqf)) readFileSync(eqf, 'latin1').split(/\r?\n/).forEach((text, i) => lines.push({ text, src: `_equates:${i + 1}` }));
  const known = new Set(cfg.segments.map(s => s.name));
  for (const m of mods) for (const [seg, ls] of m.chunks) if (!known.has(seg) && ls.some(x => x.text.replace(/;.*$/, '').trim() !== '')) throw new Error(`${m.name}: content in segment ${seg}, which the memory map does not define`);
  for (const mem of cfg.memory) {
    const segs = cfg.segments.filter(s => (s.run ?? s.load) === mem.name);   // assembled where it RUNS
    if (!segs.length) continue;
    lines.push({ text: '!chunk -', src: 'link' }, { text: `* = ${hx(mem.start)}`, src: `cfg:${mem.name}` });
    for (const s of segs) {
      if (s.align) lines.push({ text: '!chunk -', src: 'link' }, { text: `!align ${s.align}`, src: `cfg:${s.name}` });
      // ld65's own symbols for the BSS: zerobss clears __BSS_RUN__ .. +__BSS_SIZE__
      if (s.name === 'BSS') lines.push({ text: '__BSS_RUN__:', src: 'link' });
      for (const m of mods) {
        const ls = m.chunks.get(s.name); if (!ls) continue;
        lines.push({ text: `!chunk ${m.name}:${s.name}`, src: 'link' }, ...ls);
        todo.push({ mod: m.name, seg: s.name });
      }
      if (s.name === 'BSS') lines.push({ text: '__BSS_END__:', src: 'link' }, { text: '__BSS_SIZE__ = __BSS_END__ - __BSS_RUN__', src: 'link' });
      // the startup code expects one zero byte after INIT (ld65's empty constructor table); __CONSTRUCTOR_TABLE__ follows it
      if (s.name === 'INIT') lines.push({ text: '!chunk -', src: 'link' }, { text: '\t!byte 0', src: 'link' });
    }
  }
  return { lines, todo, cfg, mods, lay, loadSegs, ovl, plc };
}

// The output files are CONCATENATIONS, not memory images (ld65's rule, kept): each memory area with a file contributes its non-bss segments' bytes from the area start to
// the end of the last of them (zero-filled where nothing was emitted), padded to the area's size when it says fill=yes. The areas of one file follow each other with no
// regard for their addresses -- HILUTS (all zeros, $9800) lands at the file offset where DATA ended ($946e), and the packed program loads those zeros there.
// A VIRTUAL area (the merged files' LOADIMG) has no address at all: its segments' bytes are taken from where they were assembled (their RUN addresses) and appended
// wherever the file stands; loads[seg] says where that is once the packed program has decrunched, which is what the copy table needs.
function buildFiles(res, cfg, todo) {
  const files = new Map(), fileBase = new Map(), loads = {};      // file -> Buffer[], file -> the address of its first byte, merged segment -> { RUN, SIZE, LOAD }
  for (const mem of cfg.memory) {
    if (!mem.file) continue; const f = mem.file === '%O' ? 'doom_u128.prg' : mem.file;
    const dataSegs = cfg.segments.filter(s => s.load === mem.name && !['bss', 'zp'].includes(s.type));
    const chunksOf = s => todo.filter(t => t.seg === s.name).map(t => res.chunks.find(c => c.id === `${t.mod}:${t.seg}`)).filter(c => c && c.end > c.start);
    const bytesOf = c => { const b = Buffer.alloc(c.end - c.start); for (let a = c.start; a < c.end; a++) b[a - c.start] = res.mem[a]; return b; };
    let buf; const offs = {};
    if (mem.virtual) {
      const pieces = []; let off = 0;
      for (const s of dataSegs) {
        offs[s.name] = off; let size = 0, run = null;
        for (const c of chunksOf(s)) { run ??= c.start; const b = bytesOf(c); pieces.push(b); off += b.length; size += b.length; }
        loads[s.name] = { RUN: run ?? 0, SIZE: size, LOAD: 0 };
      }
      buf = Buffer.concat(pieces);
    } else {
      let hi = mem.start;
      for (const s of dataSegs) for (const c of chunksOf(s)) hi = Math.max(hi, c.end);
      if (mem.fill) hi = mem.start + mem.size;
      if (hi === mem.start) continue;
      buf = Buffer.alloc(hi - mem.start); for (let a = mem.start; a < hi; a++) buf[a - mem.start] = res.mem[a];
    }
    if (!buf.length) continue;
    const parts = files.get(f) ?? files.set(f, []).get(f);
    // A later area normally follows the previous one with no regard for its address. When it holds REAL data -- anything but zeros, e.g. HILUTS built by
    // MULTAB=static -- it must land at its own address, so the file is padded with zeros up to it (the packer squeezes them out).
    if (!mem.virtual && parts.length && buf.some(b => b !== 0)) {
      const base = fileBase.get(f), end = base + parts.reduce((s, p) => s + p.length, 0);
      if (end > mem.start && !BASE) throw new Error(`file ${f}: area ${mem.name} at $${mem.start.toString(16)} overlaps the previous area, which ends at $${end.toString(16)}`);
      if (end < mem.start) parts.push(Buffer.alloc(mem.start - end));
    }
    if (!parts.length) fileBase.set(f, mem.start);
    const at = fileBase.get(f) + parts.reduce((s, p) => s + p.length, 0);        // the address this area's first byte has once the file is loaded
    if (mem.virtual) for (const s of dataSegs) loads[s.name].LOAD = at + offs[s.name];
    parts.push(buf);
  }
  return { files, fileBase, loads };
}

// ---- the link ----
// The layout engine rewrites the modules first (the library: vendor/lest/tools/layout). It needs the classification of the UNMODIFIED layout, so that is linked and analysed
// first: a child run of this script with LINK_BASE=1, then classify.mjs.
let layout = null;
if (LAYOUT) {
  const env = { ...process.env, LINK_BASE: '1', ASM_ALLOW_OVERLAP: '1' };
  execFileSync(process.execPath, [join(HERE, 'link.mjs')], { env, stdio: 'pipe' });
  execFileSync(process.execPath, [join(HERE, 'tools/classify.mjs')], { env, stdio: 'pipe' });
  const zp = JSON.parse(readFileSync(join(HERE, 'layout/zp.json'), 'utf8'));
  // ZP_POOL=$30-$3f,$50-$55 overrides the pool (the zero-page probe builds a second disk whose promoted variables sit elsewhere; see zpprobe.mjs)
  if (process.env.ZP_POOL) zp.pool = process.env.ZP_POOL.split(',').flatMap(r => { const [a, b = a] = r.split('-').map(x => parseInt(x.replace('$', ''), 16)); return Array.from({ length: b - a + 1 }, (_, i) => a + i); });
  if (CQ) zp.pool = zp.pool.filter(a => ![0xf9, 0xfa, 0xfb, 0xfc, 0xfd, 0xfe, 0xff, 0xf7, 0xee].includes(a));    // CHARQUAD's own (charquad.asm, segment ZEROPAGE)
  // profile-guided: cycles a frame each variable's zero-page form saves (tools/zpprofile.mjs writes layout/zpweights.json); ZPW=0 ranks by the sites per byte as before
  const zpw = join(HERE, 'layout/zpweights.json');
  const weights = process.env.ZPW !== '0' && existsSync(zpw) ? JSON.parse(readFileSync(zpw, 'utf8')) : null;
  layout = { rows: JSON.parse(readFileSync(join(HERE, 'build/classify.json'), 'utf8')), zp, opts: { weights } };
}
const { lines, todo, cfg, mods: lmods, lay, loadSegs, ovl, plc } = layoutProgram(layout);
if (plc) { console.log(`  placed ${plc.moved} module(s) under the ROM: ${[...plc.plan.used].map(([n, u]) => n + ' ' + u + ' B').join(', ')}`); for (const x of plc.plan.report) console.log('    ' + x); }
if (ovl) for (const r of ovl.report) console.log(r);
if (lay) for (const r of lay.report) console.log(r);
// two passes when segments are merged: the first gives the sizes and so the file layout, hence the load addresses the copy table needs; the second has them
const equates = loads => loadSegs.flatMap(s => ['LOAD', 'RUN', 'SIZE'].map(k => ({ text: `__${s.name}_${k}__ = ${loads?.[s.name]?.[k] ?? 0}`, src: 'link' })));
let res = assemble([...lines, ...equates(null)]);
if (loadSegs.length) res = assemble([...lines, ...equates(buildFiles(res, cfg, todo).loads)]);
mkdirSync(IMG, { recursive: true });
for (const f of ['phigha', 'phighb']) rmSync(join(IMG, f), { force: true });      // (an area with no code writes no file: not the last build's)
const { files, loads } = buildFiles(res, cfg, todo);
for (const s of loadSegs) console.log(`  merged ${s.name.padEnd(10)} ${String(loads[s.name].SIZE).padStart(5)} B  stored at $${loads[s.name].LOAD.toString(16)}  runs at $${loads[s.name].RUN.toString(16)}`);
for (const [f, parts] of files) { const out = Buffer.concat(parts); writeFileSync(join(IMG, f), out); console.log(`  file ${f.padEnd(14)} ${String(out.length).padStart(6)} bytes`); }
writeFileSync(join(IMG, 'syms.json'), JSON.stringify(Object.fromEntries(res.labels)));
// the names of syms.json that are addresses (tools/mklbl.mjs: VICE reads every label as one): a label line `name:`, an equate of _equates.asm (KERNAL, hardware, system variables) or of a ZEROPAGE chunk; the rest are constants
{ const A = new Set(); const nm = /^([A-Za-z_][A-Za-z0-9_]*)\s*(:|=)/;
  for (const x of lines) { const t = x.text.replace(/;.*$/, '').trim(); const e = nm.exec(t); if (e && (e[2] === ':' || /^_equates:/.test(x.src ?? ''))) if (!/^MMU_CFG_/.test(e[1])) A.add(e[1]); }
  for (const m of lmods) for (const x of m.chunks.get('ZEROPAGE') ?? []) { const e = nm.exec(x.text.replace(/;.*$/, '').trim()); if (e) A.add(e[1]); }
  writeFileSync(join(IMG, 'addrs.json'), JSON.stringify([...A].filter(n => res.labels.has(n)))); }
// address -> source line, for the profiler (tools/hotlines.mjs): [at, length, 'module:line', text]
writeFileSync(join(IMG, 'lines.json'), JSON.stringify(res.listing.filter(l => l.where && !/^!/.test(l.src)).map(l => [l.at, l.len, l.where, l.src])));
{ const sz = {}; for (const c of res.chunks) { const seg = c.id.split(':')[1]; if (seg) sz[seg] = (sz[seg] ?? 0) + (c.end - c.start); } writeFileSync(join(IMG, 'segments.json'), JSON.stringify(sz)); }
writeFileSync(join(IMG, 'chunks.json'), JSON.stringify(res.chunks.map(c => ({ id: c.id, start: c.start, end: c.end }))));      // every chunk's address range (tools/memmap.mjs)

// vars.json: every named variable of the data segments -- name, address, size (to the next name in its chunk) -- so a test can compare game STATE by name
// whatever the layout. Names come from the LABEL LINES of the chunks (never from address ranges: a constant whose value happens to be a zero-page address is
// not a variable). Zero page: the equates of every module's ZEROPAGE chunk (zeropage.asm, and layout_gen's promoted variables) and the library's zero-page
// labels, each running to the next one (at most 8 bytes). `reloc`: a DATA variable whose data holds `!word symbol` -- a table of addresses, whose values move
// with the layout and are compared by what they point to, not by value.
{
  const vars = [];
  const VSEG = new Set(['DATA', 'BSS', 'ZPSAVE']);
  const linesOf = new Map(); for (const m of lmods) for (const [seg, ls] of m.chunks) linesOf.set(`${m.name}:${seg}`, ls);
  const code = x => x.text.replace(/;.*$/, '').trim();
  const labelsIn = id => (linesOf.get(id) ?? []).map(code).map(t => /^([A-Za-z_][A-Za-z0-9_]*):/.exec(t)?.[1]).filter(n => n && res.labels.has(n));
  const reloc = new Set();
  for (const [id, ls] of linesOf) {
    if (!id.endsWith(':DATA')) continue;
    let cur = [], fresh = true;
    for (const t of ls.map(code)) {
      const lm = /^([A-Za-z_][A-Za-z0-9_]*):/.exec(t);
      if (lm) { if (!fresh) { cur = []; fresh = true; } cur.push(lm[1]); }
      else if (/^!/.test(t)) { fresh = false; if (/^!word\s/.test(t) && /[A-Za-z_]/.test(t.replace(/^!word/, '').replace(/\$[0-9a-fA-F]+/g, ''))) for (const n of cur) reloc.add(n); }
    }
  }
  // exact sizes of BSS variables: the `!res n` / `!fill n, 0` after the label(s), not the distance to the next label (which grows when neighbours are promoted away)
  const bssSize = new Map();
  for (const [id, ls] of linesOf) {
    if (!/:(BSS|ZPSAVE)$/.test(id)) continue;
    let pend = [];
    for (const t of ls.map(code)) {
      const lm = /^([A-Za-z_][A-Za-z0-9_]*):/.exec(t); if (lm) { pend.push(lm[1]); continue; }
      const rm = /^!(?:res|fill)\s+([0-9]+)/.exec(t); if (rm) { for (const n of pend) bssSize.set(n, +rm[1]); pend = []; } else if (t !== '') pend = [];
    }
  }
  for (const c of res.chunks) {
    const [mod, seg] = c.id.split(':'); if (!VSEG.has(seg) || c.end <= c.start) continue;
    const ls = labelsIn(c.id).map(n => [n, res.labels.get(n)]).filter(([, a]) => a >= c.start && a < c.end).sort((x, y) => x[1] - y[1]);
    ls.forEach(([name, addr], i) => { const next = ls.slice(i + 1).find(([, a]) => a > addr); vars.push({ name, addr, size: bssSize.get(name) ?? ((next ? next[1] : c.end) - addr), seg, mod, ...(reloc.has(name) ? { reloc: true } : {}) }); });
  }
  // overlaid locals have no label line any more (an equate into the shared area); named here so the tests can skip them (at any time their bytes belong to some other function)
  for (const o of ovl?.overlaid ?? []) if (res.labels.has(o.name)) vars.push({ name: o.name, addr: res.labels.get(o.name), size: o.size, seg: 'BSS', mod: 'overlay', overlay: true });
  const zp = [];
  const zsize = new Map();     // layout_gen's equates say their size in a comment: `name = $1e ; 4 byte(s), ...`
  for (const m of lmods) for (const x of m.chunks.get('ZEROPAGE') ?? []) { const t = code(x); const e = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*\$([0-9a-fA-F]{1,2})\b/.exec(t); if (e) { zp.push([e[1], parseInt(e[2], 16)]); const sz = /;\s*([0-9]+) byte/.exec(x.text); if (sz) zsize.set(e[1], +sz[1]); } }
  for (const c of res.chunks) if (c.id.endsWith(':ZEROPAGE')) for (const n of labelsIn(c.id)) zp.push([n, res.labels.get(n)]);
  zp.sort((x, y) => x[1] - y[1]);
  // a named zero-page variable runs to the next NAMED one, not to a promoted variable that happens to sit just above it (that would grow its recorded size when the pool moves)
  zp.forEach(([name, addr], i) => { const next = zp.slice(i + 1).find(([n, a]) => a > addr && (zsize.has(name) || !zsize.has(n))); if (addr >= 2) vars.push({ name, addr, size: zsize.get(name) ?? Math.min(8, next ? next[1] - addr : 1), seg: 'ZP', mod: 'zeropage' }); });
  writeFileSync(join(IMG, 'vars.json'), JSON.stringify(vars));
}

console.log(`link: ${files.size} files written to ${IMG.slice(HERE.length + 1)}${LAYOUT ? ' (layout engine on)' : ''}`);

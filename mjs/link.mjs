// link.mjs -- the linker of the port: the cfg's memory map + the modules' asm  ->  one assembly  ->  the image(s).
//
//   node mjs/link.mjs pinned [mod ...]     each listed module's chunks go to the ADDRESS THE ORIGINAL BUILD GAVE THEM; every other symbol comes
//                                          from the original's label file. Then each chunk's bytes are compared with the original's. This is how a
//                                          module is ported and checked while the rest of the program is still cc65's.
//   node mjs/link.mjs natural              all modules, laid out by the cfg (segment order, region order, alignment). Files are written to
//                                          mjs/build/img/ and compared with the original's.
//
// A module is mjs/asm/<name>.asm (project) or mjs/asm/rt/<name>.asm (runtime library), split into chunks at `!segment NAME` lines.
import { readFileSync, existsSync, writeFileSync, mkdirSync, readdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { assemble } from './tools/asm.mjs';
import { loadRef, BSS_SEGS } from './tools/refimage.mjs';
import { parseCfg, promoteZeroPage, loadcopyModule } from './vendor/lest/tools/layout/index.mjs';
import { generate } from './generators/index.mjs';
import { execFileSync } from 'child_process';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '..');
// `natural layout` (or LAYOUT=1): the layout engine is on and the images go to build/img-layout, so the byte-identical build's build/img is left alone
// BUILD OPTIONS read by `!ifopt` in the asm: MULTAB=static builds the quarter-square multiply tables at build time (default: the program makes them at run time)
// MERGE=1: stackcode, sluts, lowcode and hicode are stored in the main image and copied to their run addresses at start-up (layout/merged.cfg), not loaded from the disk
const BUILD_OPTS = { MULTAB: process.env.MULTAB ?? 'runtime', MERGE: process.env.MERGE ?? '0', FIXDRAW: process.env.FIXDRAW ?? '0' };   // FIXDRAW=1: the same-height cache fix in drawColumnTransparent (a bug of the original)
const LAYOUT = process.argv.includes('layout') || process.env.LAYOUT === '1';
// a VARIANT build (the layout engine, or any non-default build option) is not the cc65 build any more: its images go to build/img-layout and are not compared with the original
const VARIANT = LAYOUT || process.argv.includes('variant') || BUILD_OPTS.MULTAB !== 'runtime' || BUILD_OPTS.MERGE === '1' || BUILD_OPTS.FIXDRAW === '1';
const IMG = join(HERE, VARIANT ? 'build/img-layout' : 'build/img');
const CFG = join(ROOT, 'doom_c128_cc65.cfg');
const hx = n => '$' + n.toString(16).padStart(4, '0');

// ---- the cfg ----

// ---- modules ----
export function readModule(name) {
  const p = [join(HERE, 'asm', name + '.asm'), join(HERE, 'asm/rt', name + '.asm')].find(existsSync);
  if (!p) return null;
  const chunks = new Map();            // segment -> lines [{text, src}]
  let seg = 'CODE'; const order = ['CODE']; chunks.set('CODE', []);   // ca65's default segment
  // preprocessing, before the lines go anywhere:
  //   !ifopt NAME=value / !else / !endif   build options (BUILD_OPTS below: environment variables such as MULTAB=static)
  //   !gen <name>                          replaced by generators/index.mjs's lines for <name> (the math tables)
  const keep = []; const stack = [];
  readFileSync(p, 'latin1').split(/\r?\n/).forEach((text, i) => {
    const t = text.trim(), src = `${name}:${i + 1}`;
    let om;
    if ((om = /^!ifopt\s+(\w+)=(\S+)/.exec(t))) { stack.push({ on: (BUILD_OPTS[om[1]] ?? '') === om[2], parent: stack.every(s => s.on) }); return; }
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

// names a module defines (labels and equates), to know which original-build symbols the module replaces
const definedNames = mod => {
  const s = new Set();
  for (const lines of mod.chunks.values()) for (const { text } of lines) {
    const t = text.replace(/;.*$/, '');
    let m = /^([A-Za-z_@][A-Za-z0-9_@]*):/.exec(t); if (m) s.add(m[1]);
    m = /^([A-Za-z_@][A-Za-z0-9_@]*)\s*=/.exec(t); if (m) s.add(m[1]);
  }
  return s;
};

const modName = short => short.replace(/\.o$/, '');

// ---- pinned ----
function pinned(names, ref) {
  const mods = names.map(readModule);
  mods.forEach((m, i) => { if (!m) throw new Error(`no asm for module ${names[i]}`); });
  const defs = new Set(); for (const m of mods) for (const n of definedNames(m)) defs.add(n);
  const lines = [];
  // the original's symbols for everything the ported modules do not define
  const ext = [...ref.labels].filter(([n]) => !defs.has(n));
  lines.push({ text: '; ---- symbols of the original build', src: 'ref' });
  for (const [n, a] of ext) lines.push({ text: `${n} = ${hx(a)}`, src: 'ref' });
  const todo = [];
  for (const m of mods) {
    const rm = ref.modules.find(x => modName(x.short) === m.name);
    if (!rm) throw new Error(`module ${m.name} is not in the original's map`);
    for (const seg of m.order) {
      const rc = rm.segs[seg];
      if (!rc) throw new Error(`${m.name}: the original has no ${seg} chunk`);
      lines.push({ text: `!chunk ${m.name}:${seg}`, src: 'pin' }, { text: `* = ${hx(rc.addr)}`, src: 'pin' }, ...m.chunks.get(seg));
      todo.push({ mod: m.name, seg, rc });
    }
  }
  return { lines, todo };
}

function report(res, todo, ref) {
  let bad = 0, ok = 0;
  const byId = new Map(res.chunks.map(c => [c.id, c]));
  for (const t of todo) {
    const c = byId.get(`${t.mod}:${t.seg}`); const want = ref.read(t.mod + '.o', t.seg);
    const isBss = BSS_SEGS.has(t.seg);
    const size = c.end - c.start;
    if (size !== t.rc.size) { bad++; console.log(`  SIZE  ${t.mod}:${t.seg}  got ${size}  want ${t.rc.size}`); continue; }
    if (isBss) { ok++; continue; }
    let first = -1, n = 0;
    for (let i = 0; i < want.length; i++) { const g = res.wrote[c.start + i] ? res.mem[c.start + i] : 0; if (g !== want[i]) { n++; if (first < 0) first = i; } }
    if (n) {
      bad++;
      const at = c.start + first;
      const near = res.listing.filter(l => l.at <= at && l.at + l.len > at)[0];
      console.log(`  BYTES ${t.mod}:${t.seg}  ${n} of ${want.length} differ, first at +${first} ($${at.toString(16)}): got ${res.mem[at].toString(16)} want ${want[first].toString(16)}  ${near ? `[${near.src}]` : ''}`);
    } else { ok++; console.log(`  ok    ${t.mod}:${t.seg}  ${want.length} bytes`); }
  }
  return { bad, ok };
}

// ---- natural: the cfg lays everything out ----
function natural(ref, layout) {
  const cfg = parseCfg(BUILD_OPTS.MERGE === '1' ? join(HERE, 'layout/merged.cfg') : CFG);
  const loadSegs = cfg.segments.filter(s => s.run && s.run !== s.load);      // stored in one area, run from another: copied at start-up
  // the link order: mjs/modules.json (written from the original's map once); the original's own map when it is there
  const order = ref ? ref.modules.map(m => modName(m.short)) : JSON.parse(readFileSync(join(HERE, 'modules.json'), 'utf8'));
  const mods = order.map(readModule);
  let lay = null;
  mods.forEach((m, i) => { if (!m) throw new Error(`no asm for module ${order[i]}`); });
  if (layout) { lay = promoteZeroPage(mods, layout.rows, layout.zp, layout.opts); mods.push(lay.extra); }
  if (loadSegs.length) mods.push(loadcopyModule(loadSegs));
  const lines = [], todo = [];
  const eqf = join(HERE, 'asm/rt/_equates.asm');
  if (existsSync(eqf)) readFileSync(eqf, 'latin1').split(/\r?\n/).forEach((text, i) => lines.push({ text, src: `_equates:${i + 1}` }));
  const known = new Set(cfg.segments.map(s => s.name));
  for (const m of mods) for (const [seg, ls] of m.chunks) if (!known.has(seg) && ls.some(x => x.text.replace(/;.*$/, '').trim() !== '')) throw new Error(`${m.name}: content in segment ${seg}, which the cfg does not define`);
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
        const rm = ref?.modules.find(x => modName(x.short) === m.name);
        todo.push({ mod: m.name, seg: s.name, rc: rm?.segs[s.name] });
      }
      if (s.name === 'BSS') lines.push({ text: '__BSS_END__:', src: 'link' }, { text: '__BSS_SIZE__ = __BSS_END__ - __BSS_RUN__', src: 'link' });
      // ld65 appends one zero byte to INIT for the (empty) constructor table; __CONSTRUCTOR_TABLE__ follows it
      if (s.name === 'INIT') lines.push({ text: '!chunk -', src: 'link' }, { text: '	!byte 0', src: 'link' });
    }
  }
  return { lines, todo, cfg, mods, lay, loadSegs };
}

// ld65's output files are CONCATENATIONS, not memory images: each memory area with a file contributes its non-bss segments' bytes from the area start to the end
// of the last of them (zero-filled where nothing was emitted), padded to the area's size when it says fill=yes. The areas of one file follow each other with
// no regard for their addresses -- the main program's HILUTS table (all .res zeros, $9800) lands at the file offset where DATA ended ($946e), and exomizer then
// loads those zeros there.
// A VIRTUAL area (the merged variant's LOADIMG) has no address at all: its segments' bytes are taken from where they were assembled (their RUN addresses) and
// appended wherever the file stands; loads[seg] says where that is once the packed program has decrunched, which is what the copy table needs.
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
      if (end > mem.start) throw new Error(`file ${f}: area ${mem.name} at $${mem.start.toString(16)} overlaps the previous area, which ends at $${end.toString(16)}`);
      if (end < mem.start) parts.push(Buffer.alloc(mem.start - end));
    }
    if (!parts.length) fileBase.set(f, mem.start);
    const at = fileBase.get(f) + parts.reduce((s, p) => s + p.length, 0);        // the address this area's first byte has once the file is loaded
    if (mem.virtual) for (const s of dataSegs) loads[s.name].LOAD = at + offs[s.name];
    parts.push(buf);
  }
  return { files, fileBase, loads };
}

const [mode, ...rest] = process.argv.slice(2);
if (mode === 'pinned') {
  const ref = loadRef();
  const { lines, todo } = pinned(rest, ref);
  const res = assemble(lines);
  const { bad, ok } = report(res, todo, ref);
  console.log(bad ? `pinned: ${bad} chunk(s) differ, ${ok} equal` : `pinned: all ${ok} chunk(s) equal the original's`);
  process.exit(bad ? 1 : 0);
} else if (mode === 'natural') {
  // the original build's outputs (ref-build.bat) are the oracle when they are there; without them the link still runs, unchecked
  // LAYOUT: the layout engine rewrites the modules first (the library: vendor/lest/tools/layout). It needs the classification of the UNMODIFIED build, so that is built and analysed
  // first (a child run of this script without the flag, then classify.mjs). The result no longer equals the cc65 build byte for byte: no byte comparison then.
  const ref = !VARIANT && existsSync(join(ROOT, 'map.txt')) && existsSync(join(ROOT, 'doom_u128.prg')) && existsSync(join(ROOT, 'doom128.lbl')) ? loadRef() : null;
  if (VARIANT) console.log(`  (variant build${LAYOUT ? ': layout engine on' : ''}${BUILD_OPTS.MULTAB !== 'runtime' ? ': MULTAB=' + BUILD_OPTS.MULTAB : ''}: output is not compared with the original build)`);
  else if (!ref) console.log('  (no reference build in the repo root: output is not compared with the original)');
  let layout = null;
  if (LAYOUT) {
    const env = { ...process.env, LAYOUT: '0' };
    execFileSync(process.execPath, [join(HERE, 'link.mjs'), 'natural'], { env, stdio: 'pipe' });
    execFileSync(process.execPath, [join(HERE, 'tools/classify.mjs')], { env, stdio: 'pipe' });
    layout = { rows: JSON.parse(readFileSync(join(HERE, 'build/classify.json'), 'utf8')), zp: JSON.parse(readFileSync(join(HERE, 'layout/zp.json'), 'utf8')), opts: {} };
  }
  const N = natural(ref, layout);
  const { lines, todo, cfg, mods: lmods, lay, loadSegs } = N;
  if (lay) for (const r of lay.report) console.log(r);
  // two passes when segments are merged: the first gives the sizes and so the file layout, hence the load addresses the copy table needs; the second has them
  const equates = loads => loadSegs.flatMap(s => ['LOAD', 'RUN', 'SIZE'].map(k => ({ text: `__${s.name}_${k}__ = ${loads?.[s.name]?.[k] ?? 0}`, src: 'link' })));
  let res = assemble([...lines, ...equates(null)]);
  if (loadSegs.length) res = assemble([...lines, ...equates(buildFiles(res, cfg, todo).loads)]);
  const { bad, ok } = ref ? report(res, todo.filter(t => t.rc), ref) : { bad: 0, ok: 0 };
  // labels: every symbol the original linked must have the same address here
  let lb = 0; if (ref) for (const [n, a] of ref.labels) { if (/^__.*__$/.test(n) || !ref.exports.has(n)) continue; const g = res.labels.get(n); if (g !== a) { lb++; if (lb <= 12) console.log(`  LABEL ${n}: got ${g === undefined ? 'undefined' : hx(g)} want ${hx(a)}`); } }
  // files: what the cfg writes where
  mkdirSync(IMG, { recursive: true });
  // ld65's output files are CONCATENATIONS, not memory images: each memory area with a file contributes its non-bss segments' bytes from the area start to the end
  // of the last of them (zero-filled where nothing was emitted), padded to the area's size when it says fill=yes. The areas of one file follow each other with
  // no regard for their addresses -- the main program's HILUTS table (all .res zeros, $9800) lands at the file offset where DATA ended ($946e), and exomizer then
  // loads those zeros there.
  const { files, loads } = buildFiles(res, cfg, todo);
  for (const s of loadSegs) console.log(`  merged ${s.name.padEnd(10)} ${String(loads[s.name].SIZE).padStart(5)} B  stored at $${loads[s.name].LOAD.toString(16)}  runs at $${loads[s.name].RUN.toString(16)}`);
  let fb = 0;
  for (const [f, parts] of files) {
    const out = Buffer.concat(parts);
    writeFileSync(join(IMG, f), out);
    const want = ref ? readFileSync(join(ROOT, f)) : out; let nd = 0, first = -1;
    for (let i = 0; i < Math.max(out.length, want.length); i++) if (out[i] !== want[i]) { nd++; if (first < 0) first = i; }
    console.log(`  file ${f.padEnd(14)} ${String(out.length).padStart(6)} bytes (want ${want.length})  ${nd ? `${nd} differ, first at +${first}` : 'identical'}`);
    if (nd) fb++;
  }
  writeFileSync(join(IMG, 'syms.json'), JSON.stringify(Object.fromEntries(res.labels)));
  { const sz = {}; for (const c of res.chunks) { const seg = c.id.split(':')[1]; if (seg) sz[seg] = (sz[seg] ?? 0) + (c.end - c.start); } writeFileSync(join(IMG, 'segments.json'), JSON.stringify(sz)); }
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
    const zp = [];
    const zsize = new Map();     // layout_gen's equates say their size in a comment: `name = $1e ; 4 byte(s), ...`
    for (const m of lmods) for (const x of m.chunks.get('ZEROPAGE') ?? []) { const t = code(x); const e = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*\$([0-9a-fA-F]{1,2})\b/.exec(t); if (e) { zp.push([e[1], parseInt(e[2], 16)]); const sz = /;\s*([0-9]+) byte/.exec(x.text); if (sz) zsize.set(e[1], +sz[1]); } }
    for (const c of res.chunks) if (c.id.endsWith(':ZEROPAGE')) for (const n of labelsIn(c.id)) zp.push([n, res.labels.get(n)]);
    zp.sort((x, y) => x[1] - y[1]);
    zp.forEach(([name, addr], i) => { const next = zp.slice(i + 1).find(([, a]) => a > addr); if (addr >= 2) vars.push({ name, addr, size: zsize.get(name) ?? Math.min(8, next ? next[1] - addr : 1), seg: 'ZP', mod: 'zeropage' }); });
    writeFileSync(join(IMG, 'vars.json'), JSON.stringify(vars));
  }

  console.log(bad || lb || fb ? `natural: ${bad} chunk(s), ${lb} label(s), ${fb} file(s) differ` : ref ? `natural: all ${ok} chunks, all labels and all ${files.size} files equal the original's` : `natural: ${files.size} files written (unchecked)`);
  process.exit(bad || lb || fb ? 1 : 0);
} else if (mode) { console.error('usage: link.mjs pinned <module...> | natural'); process.exit(2); }

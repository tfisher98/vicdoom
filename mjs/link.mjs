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

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '..');
const CFG = join(ROOT, 'doom_c128_cc65.cfg');
const hx = n => '$' + n.toString(16).padStart(4, '0');

// ---- the cfg ----
export function parseCfg(path = CFG) {
  const txt = readFileSync(path, 'latin1').replace(/#.*$/gm, '');
  const block = n => new RegExp(`${n}\\s*\\{([\\s\\S]*?)\\n\\s*\\}`).exec(txt)[1];
  const attrs = s => { const o = {}; for (const m of s.matchAll(/(\w+)\s*=\s*("[^"]*"|[^,;\s]+)/g)) o[m[1]] = m[2].replace(/"/g, ''); return o; };
  const num = v => (v === undefined ? undefined : v.startsWith('$') ? parseInt(v.slice(1), 16) : parseInt(v, 10));
  const memory = [], segments = [];
  for (const l of block('MEMORY').split(';')) { const m = /^\s*(\w+)\s*:(.*)$/s.exec(l); if (!m) continue; const a = attrs(m[2]); memory.push({ name: m[1], start: num(a.start), size: num(a.size), file: a.file, fill: a.fill === 'yes' }); }
  for (const l of block('SEGMENTS').split(';')) { const m = /^\s*(\w+)\s*:(.*)$/s.exec(l); if (!m) continue; const a = attrs(m[2]); segments.push({ name: m[1], load: a.load, type: a.type, align: num(a.align), optional: a.optional === 'yes' }); }
  return { memory, segments };
}

// ---- modules ----
export function readModule(name) {
  const p = [join(HERE, 'asm', name + '.asm'), join(HERE, 'asm/rt', name + '.asm')].find(existsSync);
  if (!p) return null;
  const chunks = new Map();            // segment -> lines [{text, src}]
  let seg = 'CODE'; const order = ['CODE']; chunks.set('CODE', []);   // ca65's default segment
  readFileSync(p, 'latin1').split(/\r?\n/).forEach((text, i) => {
    const m = /^!segment\s+(\S+)/.exec(text);
    if (m) { seg = m[1]; if (!chunks.has(seg)) { chunks.set(seg, []); order.push(seg); } return; }
    chunks.get(seg).push({ text, src: `${name}:${i + 1}` });
  });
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
function natural(ref) {
  const cfg = parseCfg();
  // the link order: mjs/modules.json (written from the original's map once); the original's own map when it is there
  const order = ref ? ref.modules.map(m => modName(m.short)) : JSON.parse(readFileSync(join(HERE, 'modules.json'), 'utf8'));
  const mods = order.map(readModule);
  mods.forEach((m, i) => { if (!m) throw new Error(`no asm for module ${order[i]}`); });
  const lines = [], todo = [];
  const eqf = join(HERE, 'asm/rt/_equates.asm');
  if (existsSync(eqf)) readFileSync(eqf, 'latin1').split(/\r?\n/).forEach((text, i) => lines.push({ text, src: `_equates:${i + 1}` }));
  const known = new Set(cfg.segments.map(s => s.name));
  for (const m of mods) for (const [seg, ls] of m.chunks) if (!known.has(seg) && ls.some(x => x.text.replace(/;.*$/, '').trim() !== '')) throw new Error(`${m.name}: content in segment ${seg}, which the cfg does not define`);
  for (const mem of cfg.memory) {
    const segs = cfg.segments.filter(s => s.load === mem.name);
    if (!segs.length) continue;
    lines.push({ text: '!chunk -', src: 'link' }, { text: `* = ${hx(mem.start)}`, src: `cfg:${mem.name}` });
    for (const s of segs) {
      if (s.align) lines.push({ text: '!chunk -', src: 'link' }, { text: `!align ${s.align}`, src: `cfg:${s.name}` });
      for (const m of mods) {
        const ls = m.chunks.get(s.name); if (!ls) continue;
        lines.push({ text: `!chunk ${m.name}:${s.name}`, src: 'link' }, ...ls);
        const rm = ref?.modules.find(x => modName(x.short) === m.name);
        todo.push({ mod: m.name, seg: s.name, rc: rm?.segs[s.name] });
      }
      // ld65 appends one zero byte to INIT for the (empty) constructor table; __CONSTRUCTOR_TABLE__ follows it
      if (s.name === 'INIT') lines.push({ text: '!chunk -', src: 'link' }, { text: '	!byte 0', src: 'link' });
    }
  }
  return { lines, todo, cfg };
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
  const ref = existsSync(join(ROOT, 'map.txt')) && existsSync(join(ROOT, 'doom_u128.prg')) && existsSync(join(ROOT, 'doom128.lbl')) ? loadRef() : null;
  if (!ref) console.log('  (no reference build in the repo root: output is not compared with the original)');
  const { lines, todo, cfg } = natural(ref);
  const res = assemble(lines);
  const { bad, ok } = ref ? report(res, todo.filter(t => t.rc), ref) : { bad: 0, ok: 0 };
  // labels: every symbol the original linked must have the same address here
  let lb = 0; if (ref) for (const [n, a] of ref.labels) { if (/^__.*__$/.test(n) || !ref.exports.has(n)) continue; const g = res.labels.get(n); if (g !== a) { lb++; if (lb <= 12) console.log(`  LABEL ${n}: got ${g === undefined ? 'undefined' : hx(g)} want ${hx(a)}`); } }
  // files: what the cfg writes where
  mkdirSync(join(HERE, 'build/img'), { recursive: true });
  // ld65's output files are CONCATENATIONS, not memory images: each memory area with a file contributes its non-bss segments' bytes from the area start to the end
  // of the last of them (zero-filled where nothing was emitted), padded to the area's size when it says fill=yes. The areas of one file follow each other with
  // no regard for their addresses -- the main program's HILUTS table (all .res zeros, $9800) lands at the file offset where DATA ended ($946e), and exomizer then
  // loads those zeros there.
  const files = new Map();      // file -> Buffer[]
  for (const mem of cfg.memory) {
    if (!mem.file) continue; const f = mem.file === '%O' ? 'doom_u128.prg' : mem.file;
    let hi = mem.start;
    for (const s of cfg.segments.filter(s => s.load === mem.name && !['bss', 'zp'].includes(s.type))) for (const t of todo.filter(t => t.seg === s.name)) { const c = res.chunks.find(c => c.id === `${t.mod}:${t.seg}`); if (c.end > c.start) hi = Math.max(hi, c.end); }
    if (mem.fill) hi = mem.start + mem.size;
    if (hi === mem.start) continue;
    const buf = Buffer.alloc(hi - mem.start); for (let a = mem.start; a < hi; a++) buf[a - mem.start] = res.mem[a];
    (files.get(f) ?? files.set(f, []).get(f)).push(buf);
  }
  let fb = 0;
  for (const [f, parts] of files) {
    const out = Buffer.concat(parts);
    writeFileSync(join(HERE, 'build/img', f), out);
    const want = ref ? readFileSync(join(ROOT, f)) : out; let nd = 0, first = -1;
    for (let i = 0; i < Math.max(out.length, want.length); i++) if (out[i] !== want[i]) { nd++; if (first < 0) first = i; }
    console.log(`  file ${f.padEnd(14)} ${String(out.length).padStart(6)} bytes (want ${want.length})  ${nd ? `${nd} differ, first at +${first}` : 'identical'}`);
    if (nd) fb++;
  }
  writeFileSync(join(HERE, 'build/img/syms.json'), JSON.stringify(Object.fromEntries(res.labels)));
  // vars.json: every named variable of the data segments -- name, address, size (to the next name in its chunk) -- so a test can compare game STATE by name
  // whatever the layout. Zero page: the equates of zeropage.asm and the library's zero-page labels, each running to the next one (at most 8 bytes).
  {
    const vars = [];
    const VSEG = new Set(['DATA', 'BSS', 'ZPSAVE']);
    for (const c of res.chunks) {
      const [mod, seg] = c.id.split(':'); if (!VSEG.has(seg) || c.end <= c.start) continue;
      const ls = [...res.labels].filter(([, a]) => a >= c.start && a < c.end).sort((x, y) => x[1] - y[1]);
      ls.forEach(([name, addr], i) => { const next = ls.slice(i + 1).find(([, a]) => a > addr); vars.push({ name, addr, size: (next ? next[1] : c.end) - addr, seg, mod }); });
    }
    const zp = []; const zsrc = readFileSync(join(HERE, 'asm/zeropage.asm'), 'latin1').split(/\r?\n/);
    for (const t of zsrc) { const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*\$([0-9a-fA-F]{1,2})\b/.exec(t); if (m) zp.push([m[1], parseInt(m[2], 16)]); }
    for (const c of res.chunks) if (c.id.endsWith(':ZEROPAGE')) for (const [n, a] of res.labels) if (a >= c.start && a < c.end) zp.push([n, a]);
    zp.sort((x, y) => x[1] - y[1]);
    zp.forEach(([name, addr], i) => { const next = zp.slice(i + 1).find(([, a]) => a > addr); if (addr >= 2) vars.push({ name, addr, size: Math.min(8, next ? next[1] - addr : 1), seg: 'ZP', mod: 'zeropage' }); });
    writeFileSync(join(HERE, 'build/img/vars.json'), JSON.stringify(vars));
  }

  console.log(bad || lb || fb ? `natural: ${bad} chunk(s), ${lb} label(s), ${fb} file(s) differ` : ref ? `natural: all ${ok} chunks, all labels and all ${files.size} files equal the original's` : `natural: ${files.size} files written (unchecked)`);
  process.exit(bad || lb || fb ? 1 : 0);
} else if (mode) { console.error('usage: link.mjs pinned <module...> | natural'); process.exit(2); }

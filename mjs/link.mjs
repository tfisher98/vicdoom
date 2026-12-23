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
  let seg = null; const order = [];
  readFileSync(p, 'latin1').split(/\r?\n/).forEach((text, i) => {
    const m = /^!segment\s+(\S+)/.exec(text);
    if (m) { seg = m[1]; if (!chunks.has(seg)) { chunks.set(seg, []); order.push(seg); } return; }
    if (seg === null) { if (text.trim() !== '' && !text.startsWith(';')) throw new Error(`${name}.asm:${i + 1}: text before the first !segment`); return; }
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

const [mode, ...rest] = process.argv.slice(2);
if (mode === 'pinned') {
  const ref = loadRef();
  const { lines, todo } = pinned(rest, ref);
  const res = assemble(lines);
  const { bad, ok } = report(res, todo, ref);
  console.log(bad ? `pinned: ${bad} chunk(s) differ, ${ok} equal` : `pinned: all ${ok} chunk(s) equal the original's`);
  process.exit(bad ? 1 : 0);
} else if (mode) { console.error('usage: link.mjs pinned <module...> | natural'); process.exit(2); }

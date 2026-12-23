// refimage.mjs -- the original cc65 build's output as ONE memory picture plus a table of which module owns which bytes.
// The oracle for the port: a ported module is right when its assembled bytes equal ref.read(module, segment).
//
//   import { loadRef } from './refimage.mjs';  const ref = loadRef();           // after ref-build.bat has run in the repo root
//   ref.mem[addr]                       the byte at addr (valid where ref.has[addr])
//   ref.modules                         [{ name, short, segs: { CODE: { off, size, addr }, ... } }] in link order
//   ref.segments                        { CODE: { start, end, size }, ... } from the map's "Segment list"
//   ref.labels                          Map name -> address (from doom128.lbl: every symbol the linker knew)
//   ref.read(modShort, seg)             the bytes of that module's chunk of that segment ([] for bss / empty)
//   node mjs/tools/refimage.mjs         self-check: coverage of every segment by module chunks, and the picture's extent
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { fileURLToPath } from 'url';

const ROOT = process.env.VD_ROOT || fileURLToPath(new URL('../..', import.meta.url));

// The cfg's MEMORY areas that go to files: [file, start]. %O (the main prg) is contiguous from $1bff; its first two bytes ARE the
// load address exomizer reads ($1c01) and sit at $1bff-$1c00 (crt0's header), so file offset i is address $1bff + i.
const FILES = [
  ['stackcode', 0x0100], ['sluts', 0x0f00], ['lowcode', 0x1140], ['textures', 0xa000], ['hicode', 0xad00],
  ['e1m1', 0xae00], ['e1m1mus', 0xb750], ['sounds', 0xba70],
];
const MAIN = ['doom_u128.prg', 0x1bff];
export const BSS_SEGS = new Set(['BSS', 'ZPSAVE', 'ZEROPAGE', 'NULL', 'EXTZP']);

export function loadRef(root = ROOT) {
  const mem = new Uint8Array(65536), has = new Uint8Array(65536);
  const put = (file, at) => {
    const p = join(root, file); if (!existsSync(p)) return 0;
    const b = readFileSync(p); b.forEach((v, i) => { mem[at + i] = v; has[at + i] = 1; }); return b.length;
  };
  put(...MAIN); for (const [f, a] of FILES) put(f, a);

  const map = readFileSync(join(root, 'map.txt'), 'latin1').split(/\r?\n/);
  const modules = []; let cur = null, i = 0;
  for (; i < map.length && !/^Segment list:/.test(map[i]); i++) {
    const m = /^(.+):\s*$/.exec(map[i]);
    if (m && !/^\s/.test(map[i]) && !/^(Modules list|-+)$/.test(m[1])) {
      const name = m[1], short = (/\(([^)]+)\)/.exec(name)?.[1] ?? name.split(/[\\/]/).pop());
      cur = { name, short, segs: {} }; modules.push(cur); continue;
    }
    const s = /^\s+(\S+)\s+Offs = ([0-9A-F]+)\s+Size = ([0-9A-F]+)/.exec(map[i]);
    if (s && cur) cur.segs[s[1]] = { off: parseInt(s[2], 16), size: parseInt(s[3], 16) };
  }
  { const seen = new Set(); for (const m of modules) { if (seen.has(m.short)) m.short = 'rt_' + m.short; seen.add(m.short); } }   // c128.lib has its own zeropage.o
  const segments = {};
  for (i++; i < map.length && !/^Exports list:/.test(map[i]); i++) {
    const s = /^(\S+)\s+([0-9A-F]{6})\s+([0-9A-F]{6})\s+([0-9A-F]{6})/.exec(map[i]);
    if (s) segments[s[1]] = { start: parseInt(s[2], 16), end: parseInt(s[3], 16), size: parseInt(s[4], 16) };
  }
  for (const m of modules) for (const [sn, c] of Object.entries(m.segs)) c.addr = (segments[sn]?.start ?? 0) + c.off;

  // the map's Exports list: the names that really are global. The label file also lists every module-local symbol (done, loop, ...).
  const exports = new Set();
  { let on = false; for (const l of map) { if (/^Exports list:/.test(l)) { on = true; continue; } if (/^Imports list:/.test(l)) break; if (on) for (const m of l.matchAll(/(\S+)\s+[0-9A-F]{6}\s+[A-Z]*/g)) exports.add(m[1]); } }
  const labels = new Map(), labelList = [];     // labelList keeps duplicates: the label file lists a module's non-exported symbols (done, loop ...) too, once per module
  const lbl = join(root, 'doom128.lbl');
  if (existsSync(lbl)) for (const l of readFileSync(lbl, 'latin1').split(/\r?\n/)) {
    const m = /^al ([0-9A-F]{6}) \.(\S+)/.exec(l); if (m) { labels.set(m[2], parseInt(m[1], 16)); labelList.push([m[2], parseInt(m[1], 16)]); }
  }
  const read = (short, seg) => {
    const m = modules.find(x => x.short === short); const c = m?.segs[seg];
    if (!c || !c.size || BSS_SEGS.has(seg)) return [];
    return Array.from(mem.subarray(c.addr, c.addr + c.size));
  };
  return { mem, has, modules, segments, labels, labelList, exports, read, root };
}

if (process.argv[1]?.endsWith('refimage.mjs')) {
  const ref = loadRef();
  console.log(`modules ${ref.modules.length}, segments ${Object.keys(ref.segments).length}, labels ${ref.labels.size}`);
  console.log('segment'.padEnd(11), 'start  end    size   | module chunks: sum  bytes-in-picture');
  let bad = 0;
  for (const [sn, s] of Object.entries(ref.segments)) {
    if (!s.size) continue;
    let sum = 0, inPic = 0;
    for (const m of ref.modules) { const c = m.segs[sn]; if (c?.size) { sum += c.size; if (!BSS_SEGS.has(sn)) for (let a = c.addr; a < c.addr + c.size; a++) inPic += ref.has[a] ? 1 : 0; } }
    const ok = sum === s.size && (BSS_SEGS.has(sn) || inPic === sum);
    if (!ok) bad++;
    console.log(sn.padEnd(11), s.start.toString(16).padStart(5, '0'), s.end.toString(16).padStart(5, '0'), s.size.toString(16).padStart(5, '0'), ' |', sum.toString(16).padStart(5, '0'), inPic.toString(16).padStart(5, '0'), ok ? '' : '  <-- MISMATCH');
  }
  console.log(bad ? `${bad} segment(s) not fully covered` : 'every segment is covered by its modules and present in the picture');
}

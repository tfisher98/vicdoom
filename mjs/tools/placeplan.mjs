// placeplan.mjs [trace] -- which code may live under the KERNAL ROM: writes the `modules` and `procs` of layout/place.json from what the headless machine saw.
//
//   PLACE=0 node mjs/build.mjs                                   a build with everything in the main RAM (the addresses the trace is read against)
//   MODETRACE=build/modetrace.bin HEADLESS=1 ... node mjs/test-all.mjs     every test run adds to the trace (tools/machine.mjs: per address, run with the ROM mapped / in the game mode)
//   node mjs/tools/placeplan.mjs [build/modetrace.bin]           the plan
//
// UNITS: a `.proc` block of a compiled module (the original's C), or the whole CODE chunk of a module without them (the hand-written ones). A unit is ELIGIBLE when
//   * the trace saw it run in the game mode (CR $3e: no ROM; $c000-$feff is RAM), and never with the ROM mapped (CR bits 5-4 not 11: the KERNAL mode, where the menus, the summary screens and the loads run),
//   * no unit that ran with the ROM mapped can reach it: the references of a unit (jsr, jmp, #<, !word, ...) give the graph, and everything reachable from a ROM-mode unit is pinned (a dispatcher, `_main`,
//     which holds the menu loop and the game loop, is not followed: its callees are decided by what the trace saw of them),
//   * it is not reachable from an interrupt handler (the raster IRQ runs in the game mode, but the KERNAL's own IRQ in the other).
//   * no other code can reach it that may run with the ROM mapped: the code segments that run in the KERNAL mode or in either (rules.romSegments: the start-up, the low code, the boot and the mode switches) and
//     the code of a module outside its procedures when the module ran with the ROM mapped, are roots as well; the references that count include data (a variable in a placed chunk reads as ROM there),
//   * code no test saw in the game mode is of unknown mode (the summary screen: no scenario gets as far): a root too.
// Whatever the tests did not run stays where it is. The trace is evidence, not proof: the real-VICE run (the ROM really is there) is the check, and the table printed here is for a human's review.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
const MJS = join(dirname(fileURLToPath(import.meta.url)), '..');
const trace = readFileSync(process.argv[2] ?? join(MJS, 'build/modetrace.bin'));
const IMGDIR = join(MJS, process.env.BUILD_VARIANT ? `build/${process.env.BUILD_VARIANT}/img` : 'build/img');      // the build the trace was made on (PLACE=0)
const syms = JSON.parse(readFileSync(join(IMGDIR, 'syms.json'), 'utf8'));
const chunks = JSON.parse(readFileSync(join(IMGDIR, 'chunks.json'), 'utf8'));
const cfgPath = process.env.PLACEFILE ? join(MJS, '..', process.env.PLACEFILE) : join(MJS, 'layout/place.json'), rules = JSON.parse(readFileSync(cfgPath, 'utf8'));
const DISPATCH = new Set(rules.dispatch ?? ['_main']), IRQ_ROOTS = rules.irqRoots ?? ['playSoundIrq', 'updateInput', 'playSoundIrqV'], NEVER = new Set(rules.never ?? []);
const order = JSON.parse(readFileSync(join(MJS, 'modules.json'), 'utf8'));

// ---- the units
const ROOT_SEGS = new Set(rules.romSegments ?? ['STARTUP', 'INIT', 'STACKCODE', 'LOWCODE', 'LOWCODE2', 'HICODE', 'CQCOMMON', 'HRTABS', 'CQMIR', 'CQCODE']);
const units = [], pseudo = []; const labelOwner = new Map();
for (const mod of order) {
  const p = [join(MJS, 'asm', mod + '.asm'), join(MJS, 'asm/rt', mod + '.asm')].find(existsSync); if (!p) continue;
  const ch = chunks.find(c => c.id === `${mod}:CODE`);
  let seg = 'CODE'; const lines = [], bySeg = new Map();
  for (const l of readFileSync(p, 'latin1').split(/\r?\n/)) { const m = /^!segment\s+(\S+)/.exec(l.trim()); if (m) { seg = m[1]; continue; } if (seg === 'CODE') lines.push(l); else (bySeg.get(seg) ?? bySeg.set(seg, []).get(seg)).push(l); }
  for (const [s, ls] of bySeg) if (ROOT_SEGS.has(s) && chunks.some(c => c.id === `${mod}:${s}` && c.end > c.start)) pseudo.push({ id: `${mod}:${s}`, mod, name: `${mod}:${s}`, why: `code segment ${s} (may run in the KERNAL mode)`, text: ls });
  if (!ch || ch.end <= ch.start) continue;      // (no CODE chunk: nothing to place; its other segments are above)
  const procs = []; let cur = null;
  // (a label of this build that lies in this module's chunk: not the !ifopt variant of another module's)
  lines.forEach((l, i) => { const m = cur ? null : /^([A-Za-z_]\w*):\t; \.proc (\S+)/.exec(l); if (m && syms[m[1]] >= ch.start && syms[m[1]] < ch.end) cur = { name: m[1], from: i }; else if (cur && /; \.endproc/.test(l)) { cur.to = i; procs.push(cur); cur = null; } });
  if (procs.length) {
    const inProc = new Set(); for (const u of procs) for (let k = u.from; k <= u.to; k++) inProc.add(k);
    pseudo.push({ id: `${mod}:CODE(outside the procedures)`, mod, name: `${mod}:CODE(rest)`, rest: true, why: `the code of ${mod} outside its procedures`, text: lines.filter((_, k) => !inProc.has(k)) });
    const starts = procs.map(u => syms[u.name]).sort((a, b) => a - b);
    for (const u of procs) { const a = syms[u.name], next = starts.find(s => s > a) ?? ch.end; units.push({ id: `${mod}:${u.name}`, mod, name: u.name, whole: false, start: a, end: Math.min(next, ch.end), text: lines.slice(u.from, u.to + 1) }); }
  } else units.push({ id: mod, mod, name: mod, whole: true, start: ch.start, end: ch.end, text: lines });
}
for (const u of units) for (const l of u.text) { const m = /^([A-Za-z_][A-Za-z0-9_]*):/.exec(l); if (m) labelOwner.set(m[1], u); }
const seen = (u, bit) => { for (let a = u.start; a < u.end; a++) if (trace[a] & bit) return true; return false; };
for (const u of units) { u.rom = seen(u, 1); u.game = seen(u, 2); u.size = u.end - u.start; }

// ---- the references
const idRe = /[A-Za-z_][A-Za-z0-9_]*/g;
for (const u of units) { u.refs = new Set(); for (const l of u.text) for (const w of l.replace(/;.*/, '').match(idRe) ?? []) { const o = labelOwner.get(w); if (o && o !== u) u.refs.add(o); } }
for (const u of pseudo) { u.refs = new Set(); for (const l of u.text) for (const w of l.replace(/;.*/, '').match(idRe) ?? []) { const o = labelOwner.get(w); if (o) u.refs.add(o); } }
const callers = new Map(units.map(u => [u, []])); for (const u of units) for (const r of u.refs) callers.get(r).push(u);
const owner = n => labelOwner.get(n);
// the raster-IRQ-free reading of the references: dispatchers are not followed
const pinned = new Set();
const mark = (u, why) => { if (pinned.has(u)) return; pinned.add(u); u.why = why; for (const r of u.refs) if (!DISPATCH.has(r.name)) mark(r, `reached from ${u.id}`); };
for (const u of units) if (u.rom && !DISPATCH.has(u.name)) mark(u, 'ran with the ROM mapped');
// code no test saw run in the game mode is of unknown mode (the summary screen, the victory screen, ...): it may run with the ROM mapped, and so may everything it can reach
for (const u of units) if (!u.game && !DISPATCH.has(u.name)) mark(u, 'not seen in the game mode: unknown');
// the pseudo units: a module's rest is a root when the module ran with the ROM mapped, the segments always
const romMods = new Set(units.filter(u => u.rom).map(u => u.mod));
for (const u of pseudo) if (!u.rest || romMods.has(u.mod)) { u.refs.forEach(r => { if (!DISPATCH.has(r.name)) mark(r, `reached from ${u.id}`); }); }
for (const n of IRQ_ROOTS) { const u = owner(n); if (u) mark(u, `interrupt root ${n}`); }
for (const u of units) if (DISPATCH.has(u.name) || NEVER.has(u.id) || NEVER.has(u.mod)) { pinned.add(u); u.why ??= 'pinned by place.json'; }
const eligible = units.filter(u => u.game && !pinned.has(u));
console.log('unit'.padEnd(34), 'bytes'.padStart(6), ' mode seen   status');
for (const u of units.slice().sort((a, b) => b.size - a.size)) console.log(u.id.padEnd(34), String(u.size).padStart(6), ' ' + `${u.rom ? 'rom ' : '    '}${u.game ? 'game' : '    '}`.padEnd(10), eligible.includes(u) ? 'ELIGIBLE' : u.game || u.rom ? (u.why ?? '') : 'not run: stays');
const tot = eligible.reduce((s, u) => s + u.size, 0);
console.log(`\neligible: ${eligible.length} units, ${tot} bytes (the regions hold ${rules.regions.length ? '4096 + 7936' : '?'})`);
// ---- the plan
const modules = eligible.filter(u => u.whole).map(u => u.mod), procs = {};
for (const u of eligible) if (!u.whole) (procs[u.mod] ??= []).push(u.name);
if (process.env.WRITE !== '0') { writeFileSync(cfgPath, JSON.stringify({ ...rules, modules, procs }, null, 2) + '\n'); console.log(`wrote ${cfgPath}`); }

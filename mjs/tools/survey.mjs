// survey.mjs -- every function of the game: who calls whom, which can recurse, how it takes its arguments, how much software-stack traffic it carries.
//   node mjs/tools/survey.mjs [list]        writes mjs/build/survey.json
//
// The input is mjs/asm/*.asm. A function is a `name:  ; .proc name` label up to `; .endproc`. For the compiled C modules the signature comes from the comment cc65 left above it
// (`; unsigned char __near__ __fastcall__ name (unsigned char, short)`): arguments are pushed on the software stack (sp, $02/$03) left to right, the last one rides in A:X
// (fastcall); the return value is in A (X = 0 for a char) or A:X. cc65's -Cl made the LOCALS static, so the stack carries arguments and expression temporaries only.
//
// CALL GRAPH: `jsr f`, `jmp f` (a tail call) and the branch macros give the edges; the one indirect call (`jsr callax`, the enemy actions) gets an edge to every function whose
// address is taken (`#<f`, or `!word f` in a table). RECURSION is a cycle in that graph (Tarjan's strongly connected components, and a self edge). Whatever is NOT on a cycle cannot
// be on the stack twice from the main line; a function that an INTERRUPT handler can reach is reported separately ("irq-reachable": it could run on top of itself) -- the
// interrupt handlers are the hand-written routines installed in the IRQ vector, listed in IRQ_ROOTS.
import { readFileSync, readdirSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
const MJS = join(dirname(fileURLToPath(import.meta.url)), '..');
const C_MODULES = ['vicdoom', 'p_enemy', 'display_geometry', 'menu', 'automap', 'summary', 'display_screen_c', 'core_system_c'];
const IRQ_ROOTS = ['playSoundIrq', 'updateInput'];    // the vector's handler (playSound_c128.asm: it calls updateInput and the music code, no C) and the keyboard scan it calls
const SIZE = t => (/\*|short|int|\bshort\b/.test(t) && !/long/.test(t) ? 2 : /long/.test(t) ? 4 : 1);

const files = readdirSync(join(MJS, 'asm')).filter(f => f.endsWith('.asm')).map(f => f.replace(/\.asm$/, ''));
const funcs = new Map();     // name -> { name, mod, kind, sig, params, lines, calls:Set, stack: {...} }
const textOf = new Map();
for (const mod of files) {
  const lines = readFileSync(join(MJS, 'asm', mod + '.asm'), 'latin1').split(/\r?\n/); textOf.set(mod, lines);
  for (let i = 0; i < lines.length; i++) {
    const m = /^([A-Za-z_][A-Za-z0-9_]*):\t; \.proc (\S+)/.exec(lines[i]); if (!m) continue;
    let sig = null; for (let k = i - 1; k >= Math.max(0, i - 6); k--) { const s = /^; (.*) __near__ (?:__fastcall__ )?([A-Za-z_0-9]+) \((.*)\)$/.exec(lines[k]); if (s) { sig = { ret: s[1], args: s[3] === 'void' ? [] : s[3].split(',').map(x => x.trim()) }; break; } }
    let j = i + 1; while (j < lines.length && !/; \.endproc/.test(lines[j])) j++;
    funcs.set(m[1], { name: m[1], mod, kind: C_MODULES.includes(mod) ? 'C' : 'asm', sig, body: lines.slice(i + 1, j), line: i + 1 });
  }
}
// hand-written asm also exports plain code labels (no .proc comment): drawColumn, the multiply routines, ... Any exported label whose first line is an instruction is a function; its
// body runs to the next exported label or .proc, or to a segment change.
for (const mod of files) {
  const lines = textOf.get(mod); const ex = lines.find(l => /^; exports:/.test(l)); if (!ex) continue;
  const exported = new Set(ex.replace(/^; exports:\s*/, '').split(/\s+/).filter(Boolean));
  const lab = l => /^([A-Za-z_][A-Za-z0-9_]*):/.exec(l)?.[1];
  for (let i = 0; i < lines.length; i++) {
    const n = lab(lines[i]); if (!n || !exported.has(n) || funcs.has(n)) continue;
    let k = i + 1; while (k < lines.length && /^\s*(;.*)?$/.test(lines[k])) k++;
    if (k >= lines.length || !/^\t[a-z]{3}\b/.test(lines[k])) continue;                      // data, not code
    let j = i + 1; while (j < lines.length && !/^!segment/.test(lines[j]) && !(lab(lines[j]) && exported.has(lab(lines[j]))) && !/; \.proc/.test(lines[j])) j++;
    funcs.set(n, { name: n, mod, kind: C_MODULES.includes(mod) ? 'C' : 'asm', sig: null, body: lines.slice(i + 1, j), line: i + 1 });
  }
}
const names = new Set(funcs.keys());

// ---- address taken ----
const taken = new Set();
for (const [mod, lines] of textOf) for (const l of lines) {
  const t = l.replace(/;.*$/, '');
  for (const m of t.matchAll(/#<\(?([A-Za-z_][A-Za-z0-9_]*)/g)) if (names.has(m[1])) taken.add(m[1]);
  const w = /^\s*!word\s+(.*)$/.exec(t); if (w) for (const x of w[1].split(',')) { const n = x.trim().replace(/[()]/g, ''); if (names.has(n)) taken.add(n); }
}

// ---- edges, and the stack traffic of each function ----
const HELPERS = /^(pusha|pusha0|push0|pushax|pushw|pushwysp|pushw0sp|ldaxysp|ldax0sp|staxysp|stax0sp|incsp[1-8]|decsp[1-8]|addysp|subysp|ldaxidx|pushc0|push1|pushbysp|ldaxi|ldai|staspidx)$/;
let indirect = 0;
for (const f of funcs.values()) {
  f.calls = new Set(); f.stackHelperCalls = 0; f.inlineSp = 0; f.indirect = false; f.instr = 0; const helperCounts = {};
  for (const l of f.body) {
    const t = l.replace(/;.*$/, '').trim(); if (t === '' || /^!|:$/.test(t)) continue;
    f.instr++;
    const m = /^(jsr|jmp|jeq|jne|jcc|jcs|jmi|jpl)\s+([A-Za-z_][A-Za-z0-9_]*)\s*$/.exec(t);
    if (m) {
      if (names.has(m[2]) && m[2] !== f.name + '') f.calls.add(m[2]); else if (names.has(m[2])) f.calls.add(m[2]);
      if (m[2] === 'callax') { f.indirect = true; indirect++; }
      if (HELPERS.test(m[2])) { f.stackHelperCalls++; helperCounts[m[2]] = (helperCounts[m[2]] ?? 0) + 1; }
    }
    if (/^jmp\s+\(/.test(t)) { f.indirect = true; indirect++; }      // an indirect jump (the enemy actions, written inline: jmp (ptr1)) reaches every function whose address is taken
    if (/\(sp\)/.test(t)) f.inlineSp++;
  }
  f.helperCounts = helperCounts;
}
// indirect calls reach every function whose address is taken
for (const f of funcs.values()) if (f.indirect) for (const t of taken) f.calls.add(t);

// ---- callers, recursion (Tarjan) ----
const callers = new Map([...names].map(n => [n, new Set()]));
for (const f of funcs.values()) for (const c of f.calls) callers.get(c).add(f.name);
let idx = 0; const st = [], on = new Set(), index = new Map(), low = new Map(), comp = new Map(); let ncomp = 0;
const sc = v => {
  index.set(v, idx); low.set(v, idx); idx++; st.push(v); on.add(v);
  for (const w of funcs.get(v).calls) { if (!index.has(w)) { sc(w); low.set(v, Math.min(low.get(v), low.get(w))); } else if (on.has(w)) low.set(v, Math.min(low.get(v), index.get(w))); }
  if (low.get(v) === index.get(v)) { let w; do { w = st.pop(); on.delete(w); comp.set(w, ncomp); } while (w !== v); ncomp++; }
};
for (const v of names) if (!index.has(v)) sc(v);
const size = new Map(); for (const c of comp.values()) size.set(c, (size.get(c) ?? 0) + 1);
for (const f of funcs.values()) f.recursive = size.get(comp.get(f.name)) > 1 || f.calls.has(f.name);

// ---- reachability from the interrupt handlers ----
const roots = IRQ_ROOTS.filter(n => names.has(n));
const reach = new Set(); const walk = n => { if (reach.has(n)) return; reach.add(n); for (const c of funcs.get(n).calls) walk(c); };
roots.forEach(walk);
for (const f of funcs.values()) f.irq = reach.has(f.name);
const mainReach = new Set(); const walk2 = n => { if (mainReach.has(n)) return; mainReach.add(n); for (const c of funcs.get(n).calls) walk2(c); };
if (names.has('_main')) walk2('_main');

// ---- signatures ----
for (const f of funcs.values()) { f.params = f.sig ? f.sig.args.map(a => ({ type: a, size: SIZE(a) })) : null; f.callers = [...callers.get(f.name)]; }

const out = [...funcs.values()].map(f => ({ name: f.name, mod: f.mod, kind: f.kind, args: f.params?.map(p => p.type) ?? null, argBytes: f.params?.reduce((s, p) => s + p.size, 0) ?? null, ret: f.sig?.ret ?? null,
  instr: f.instr, calls: [...f.calls].filter(c => c !== 'callax'), callers: f.callers, recursive: f.recursive, indirect: f.indirect, addressTaken: taken.has(f.name), irq: f.irq, fromMain: mainReach.has(f.name),
  stackHelperCalls: f.stackHelperCalls, inlineSp: f.inlineSp, helpers: f.helperCounts }));
writeFileSync(join(MJS, 'build/survey.json'), JSON.stringify(out));

const C = out.filter(f => f.kind === 'C'), A = out.filter(f => f.kind === 'asm');
const rec = out.filter(f => f.recursive);
console.log(`functions: ${out.length}  (${C.length} compiled C in ${C_MODULES.length} modules, ${A.length} hand-written asm)    address taken: ${taken.size}    indirect call sites: ${indirect}`);
console.log(`on a call-graph cycle (could recurse): ${rec.length}${rec.length ? ' -- ' + rec.map(f => f.name).join(' ') : ''}`);
console.log(`reachable from interrupt handlers ${roots.join(',') || '(none found)'}: ${out.filter(f => f.irq).length}`);
console.log(`unreachable from _main (dead, or called only from asm entry points): ${out.filter(f => f.kind === 'C' && !f.fromMain && !f.addressTaken).map(f => f.name).join(' ') || 'none'}`);
const withArgs = C.filter(f => f.argBytes > 0), noArgs = C.filter(f => f.argBytes === 0);
console.log(`C functions with arguments: ${withArgs.length} (${withArgs.reduce((s, f) => s + f.argBytes, 0)} argument bytes), without: ${noArgs.length}, signature unknown: ${C.filter(f => f.argBytes === null).length}`);
console.log(`stack-helper call sites in C functions: ${C.reduce((s, f) => s + f.stackHelperCalls, 0)}; inline (sp) accesses: ${C.reduce((s, f) => s + f.inlineSp, 0)}`);
if (process.argv[2] === 'list') {
  console.log('\nname                              mod                args(bytes)  callers  stackHelpers  inline(sp)  flags');
  for (const f of C.sort((a, b) => b.stackHelperCalls - a.stackHelperCalls)) console.log(f.name.padEnd(33), f.mod.padEnd(18), String((f.args ?? ['?']).join(',') || 'void').slice(0, 30).padEnd(30), String(f.callers.length).padStart(3), String(f.stackHelperCalls).padStart(9), String(f.inlineSp).padStart(10), ' ', [f.recursive && 'RECURSIVE', f.irq && 'irq', f.addressTaken && 'addr-taken', f.indirect && 'calls-indirect'].filter(Boolean).join(' '));
}

// ---- mjs/layout/procedures.json: the marking. A function is a PROCEDURE when it is not on a call-graph cycle and no interrupt handler can reach it: it can never be on the stack
// twice, so its arguments can live in static cells (see README: "Procedures"). `converted` records which have been switched to the cell convention (kept across runs; edit by hand
// or let the conversion work set it).
import { existsSync } from 'fs';
{
  const path = join(MJS, 'layout/procedures.json');
  const old = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : { procedures: [] };
  const was = new Map(old.procedures.map(p => [p.name, p]));
  const procedures = out.filter(f => !f.recursive && !f.irq).map(f => ({ name: f.name, kind: f.kind, module: f.mod, argBytes: f.argBytes, callers: f.callers.length, converted: was.get(f.name)?.converted ?? false }));
  writeFileSync(path, JSON.stringify({ note: 'procedure = not on a call-graph cycle and not reachable from an interrupt handler (tools/survey.mjs). converted = takes its arguments in static cells, not on the software stack.', procedures }, null, 1));
  console.log(`procedures.json: ${procedures.length} procedures of ${out.length} functions, ${procedures.filter(p => p.converted).length} converted`);
}

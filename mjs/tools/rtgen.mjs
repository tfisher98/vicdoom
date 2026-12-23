// rtgen.mjs -- turn the cc65 runtime library modules (no source on this machine) into mjs/asm/rt/<module>.asm by DISASSEMBLING the original build's bytes.
//
//   node mjs/tools/rtgen.mjs [module ...]
//
// For each library module in the original's map, and each of its segment chunks:
//   * code is found by recursive descent from the module's exported labels (+ every branch / jmp / jsr target inside the chunk);
//     bytes never reached stay data (`!byte`), so a jump table or an embedded constant is still byte-exact
//   * a branch target that lands INSIDE an instruction (the classic `bit abs` skip: `lda #0 / !byte $2c / lda #1`) splits that instruction
//   * operands become symbols: a label of this chunk, else the original's symbol at that address (kernal entries, other modules' routines,
//     zero-page variables like sp / ptr1), else `symbol+offset`, else a number. Immediates stay numbers (a pair that really means <sym / >sym
//     is fine while the layout is unchanged; the natural-mode link catches any that is not)
//   * BSS / zero-page chunks become `name: !res n` runs
// The result is checked, like everything else, by `link.mjs pinned <module>`.
import './porting-guard.mjs';
import { writeFileSync, mkdirSync, readdirSync, readFileSync, existsSync } from 'fs';
import { loadRef, BSS_SEGS } from './refimage.mjs';
import { OPS_BY_CODE } from './opcodes.mjs';

const hx2 = n => '$' + n.toString(16).padStart(2, '0'), hx4 = n => '$' + n.toString(16).padStart(4, '0');
const LINKER = /^__[A-Z0-9_]+__$/;           // __BSS_RUN__ and friends: the linker's own symbols, defined by link.mjs from the layout

export function genModule(ref, mod, name) {
  const byAddr = new Map();                    // address -> [names]
  // a name the label file lists at several addresses (done, loop, ...) is a module-local symbol of each: it gets its module's name in front,
  // since the new build has ONE symbol table
  const addrsOf = new Map(); for (const [n, a] of ref.labelList) (addrsOf.get(n) ?? addrsOf.set(n, new Set()).get(n)).add(a);
  const count = new Map([...addrsOf].map(([n, s]) => [n, s.size]));
  const ownCache = new Map();
  const owner = a => { if (ownCache.has(a)) return ownCache.get(a); const r = owner0(a); ownCache.set(a, r); return r; };
  const owner0 = a => { for (const m of ref.modules) for (const c of Object.values(m.segs)) if (c.size && a >= c.addr && a < c.addr + c.size) return m.short.replace(/.o$/, ''); return null; };
  const seenLocal = new Map();
  for (const [n0, a] of ref.labelList) { if (LINKER.test(n0) || n0.includes('@')) continue; let n = n0; if (!ref.exports.has(n0) && owner(a) !== null) { const base = `${owner(a) ?? 'x'}_${n0}`; const k = `${base}`; const first = seenLocal.get(k); if (first === undefined || first === a) { seenLocal.set(k, a); n = base; } else n = `${base}_${a.toString(16)}`; } const v = byAddr.get(a) ?? byAddr.set(a, []).get(a); if (!v.includes(n)) v.push(n); }
  for (const v of byAddr.values()) v.sort((x, y) => (/^[A-Z][A-Z0-9_]+$/.test(x) - /^[A-Z][A-Z0-9_]+$/.test(y)) || (x < y ? -1 : 1));   // ptr3 before MMU_CFG_CC65
  const sortedAddrs = [...byAddr.keys()].sort((a, b) => a - b);
  const prevLabel = a => { let lo = 0, hi = sortedAddrs.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (sortedAddrs[m] <= a) { r = m; lo = m + 1; } else hi = m - 1; } return r < 0 ? null : sortedAddrs[r]; };
  const out = [`; ${name}  (cc65 runtime library module ${mod.short}; disassembled from the original build by rtgen.mjs -- no source exists here)`, ''];
  for (const [seg, c] of Object.entries(mod.segs)) {
    if (!c.size) continue;
    out.push(`!segment ${seg}`);
    const lo = c.addr, hi = c.addr + c.size;
    const own = a => a >= lo && a < hi;
    if (BSS_SEGS.has(seg)) {
      const labs = sortedAddrs.filter(own);
      let pos = lo;
      const emitRes = n => { if (n > 0) out.push(`\t!res ${n}`); };
      for (let i = 0; i < labs.length; i++) { emitRes(labs[i] - pos); for (const n of byAddr.get(labs[i])) out.push(`${n}:`); pos = labs[i]; const next = i + 1 < labs.length ? labs[i + 1] : hi; emitRes(next - pos); pos = next; }
      if (!labs.length) emitRes(c.size);
      out.push('');
      continue;
    }
    const mem = ref.mem;
    const exports = sortedAddrs.filter(own);
    // ---- recursive descent ----
    const starts = new Map();                 // addr -> { len, op, mode, tgt }
    const targets = new Set(exports);         // labelled addresses inside the chunk
    const queue = [...exports];
    const decode = a => {
      const o = OPS_BY_CODE[mem[a]]; if (!o) return null;
      const len = { imp: 1, acc: 1, imm: 2, zp: 2, zpx: 2, zpy: 2, indx: 2, indy: 2, rel: 2, abs: 3, absx: 3, absy: 3, ind: 3 }[o.mode];
      if (a + len > hi) return null;
      let tgt = null;
      if (o.mode === 'rel') tgt = a + 2 + ((mem[a + 1] << 24) >> 24);
      else if (o.mode === 'abs' || o.mode === 'absx' || o.mode === 'absy') tgt = mem[a + 1] | mem[a + 2] << 8;
      return { len, mn: o.mn, mode: o.mode, tgt };
    };
    while (queue.length) {
      let a = queue.pop();
      while (own(a) && !starts.has(a)) {
        const d = decode(a); if (!d) break;
        starts.set(a, d);
        if (d.tgt !== null && own(d.tgt) && (d.mode === 'rel' || d.mn === 'jmp' || d.mn === 'jsr')) { targets.add(d.tgt); queue.push(d.tgt); }
        if (d.mn === 'rts' || d.mn === 'rti' || (d.mn === 'jmp') || d.mn === 'brk') break;
        a += d.len;
      }
    }
    // an instruction that another start lands inside of is split (printed as bytes)
    const split = new Set();
    for (const [a, d] of starts) for (let k = 1; k < d.len; k++) if (starts.has(a + k) || targets.has(a + k)) { split.add(a); break; }
    // a split instruction's bytes up to the next start are data; make sure the successor after the split is still a start
    // labels for every in-chunk target of an abs operand, too (data tables)
    // a data reference into an instruction's own bytes (self-modifying code: `sta label+1`) is written start+k; a data reference to a
    // byte that is not inside code gets a label of its own
    const coverStart = v => { for (let k = 1; k <= 2; k++) { const d = starts.get(v - k); if (d && !split.has(v - k) && d.len > k) return v - k; } return null; };
    for (const [a, d] of starts) if (!split.has(a) && d.tgt !== null && own(d.tgt) && d.mode !== 'rel') { const cs = coverStart(d.tgt); if (cs !== null) targets.add(cs); else targets.add(d.tgt); }
    const labelName = a => (byAddr.get(a) ?? [])[0] ?? `${name}_L${a.toString(16)}`;
    const sym = (v, zp) => {
      if (zp) { const n = byAddr.get(v); if (n) return n[0]; const p = prevLabel(v); if (p !== null && p >= 2 && p < 0x100 && v - p <= 3 && byAddr.get(p)[0] !== undefined) return `${byAddr.get(p)[0]}+${v - p}`; return hx2(v); }
      if (own(v) && targets.has(v)) return labelName(v);
      if (own(v)) { const cs = coverStart(v); if (cs !== null) return `${labelName(cs)}+${v - cs}`; }
      const n = byAddr.get(v); if (n) return n[0];
      if (own(v)) { const p = prevLabel(v); const base = [...targets].filter(t => t <= v && own(t)).sort((x, y) => y - x)[0]; if (base !== undefined) return `${labelName(base)}+${v - base}`; }
      const p = prevLabel(v);
      if (p !== null && v - p < 64 && p >= 0x0100 && (p < 0xd000 || p >= 0xff00)) return `${byAddr.get(p)[0]}+${v - p}`;
      return hx4(v);
    };
    let a = lo;
    const dataRun = [];
    const flushData = () => { for (let i = 0; i < dataRun.length; i += 8) out.push(`\t!byte ${dataRun.slice(i, i + 8).map(hx2).join(',')}`); dataRun.length = 0; };
    while (a < hi) {
      const isLabel = targets.has(a) || byAddr.has(a) && own(a);
      if (isLabel) { flushData(); const names = byAddr.get(a) ?? [labelName(a)]; for (const n of names) out.push(`${n}:`); if (targets.has(a) && !byAddr.has(a) && !names.length) out.push(`${labelName(a)}:`); }
      const d = starts.get(a);
      if (d && !split.has(a)) {
        flushData();
        let op = '';
        const b1 = mem[a + 1], w = mem[a + 1] | mem[a + 2] << 8;
        switch (d.mode) {
          case 'imp': break; case 'acc': op = ''; break;
          case 'imm': op = '#' + hx2(b1); break;
          case 'zp': op = sym(b1, true); break; case 'zpx': op = sym(b1, true) + ',x'; break; case 'zpy': op = sym(b1, true) + ',y'; break;
          case 'indx': op = `(${sym(b1, true)},x)`; break; case 'indy': op = `(${sym(b1, true)}),y`; break;
          case 'rel': op = sym(d.tgt); break;
          case 'abs': op = sym(w); break; case 'absx': op = sym(w) + ',x'; break; case 'absy': op = sym(w) + ',y'; break;
          case 'ind': op = `(${sym(w)})`; break;
        }
        out.push(`\t${d.mn}${op ? ' ' + op : ''}`);
        a += d.len;
      } else {
        dataRun.push(mem[a]); a++;
        if (targets.has(a) || byAddr.has(a)) flushData();
      }
    }
    flushData();
    out.push('');
  }
  return out.join('\n');
}

if (process.argv[1]?.endsWith('rtgen.mjs')) {
  const ref = loadRef();
  const proj = new Set(['zeropage', 'core_system', 'core_system_c', 'core_math', 'display_screen', 'display_screen_c', 'display_geometry', 'vicdoom', 'menu', 'automap', 'p_enemy', 'summary', 'cheatsAsm', 'utilAsm_c128', 'enemy', 'm_random', 'doomlogo', 'drawLine', 'doomfont', 'textures', 'dpsounds', 'playSound_c128', 'drawColumnAsm_c128', 'mapAsm']);
  const only = process.argv.slice(2);
  mkdirSync(new URL('../asm/rt/', import.meta.url), { recursive: true });
  let n = 0;
  for (const m of ref.modules) {
    const base = m.short.replace(/\.o$/, '');
    if (proj.has(base)) continue;
    const name = base;
    if (only.length && !only.includes(name)) continue;
    const target = new URL(`../asm/rt/${name}.asm`, import.meta.url);
    if (existsSync(target) && /^; HAND-EDITED/.test(readFileSync(target, 'latin1'))) { console.log(`${name}: HAND-EDITED, left alone`); continue; }
    writeFileSync(target, genModule(ref, m, name)); n++;
  }
  // the symbols that are not inside any module's bytes: KERNAL entry points, hardware, system variables, the zero-page equates the library's own .inc files define
  const owned = a => ref.modules.some(m => Object.values(m.segs).some(c => c.size && a >= c.addr && a < c.addr + c.size));
  const projDefs = new Set();
  for (const f of readdirSync(new URL('../asm/', import.meta.url))) if (f.endsWith('.asm')) for (const l of readFileSync(new URL('../asm/' + f, import.meta.url), 'latin1').split(/\r?\n/)) { const m = /^([A-Za-z_@][A-Za-z0-9_@]*)(:|\s*=)/.exec(l); if (m) projDefs.add(m[1]); }
  const eq = ['; _equates: symbols of the original build that name no byte of any module (KERNAL entries, system variables, hardware) -- generated by rtgen.mjs', ''];
  for (const [n0, a] of [...ref.labels].sort((x, y) => x[1] - y[1] || (x[0] < y[0] ? -1 : 1))) if (!/^__[A-Z0-9_]+__$/.test(n0) && !n0.includes('@') && !owned(a) && !projDefs.has(n0)) eq.push(`${n0} = $${a.toString(16).padStart(a < 256 ? 2 : 4, '0')}`);
  writeFileSync(new URL('../asm/rt/_equates.asm', import.meta.url), eq.join('\n') + '\n');
  console.log(`${n} runtime modules written to mjs/asm/rt/ (+ _equates.asm)`);
}

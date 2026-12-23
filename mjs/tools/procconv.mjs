// procconv.mjs -- convert functions to the PROCEDURE calling convention: arguments in static cells instead of on cc65's software stack.
//
//   node mjs/tools/procconv.mjs report            analyse every function (stack-depth model); say what would be converted and why not
//   PORTING=1 node mjs/tools/procconv.mjs apply [fn,fn,...]   rewrite the asm of those functions (default: all that can be) and write the cells
//
// Model. cc65 fastcall: the LAST argument arrives in A(:X), the earlier ones were pushed on the stack by the caller (pusha, pushax, ...); a C callee pushes the last one too (first instruction),
// reads its arguments with `ldy #k / lda (sp),y`, `jsr ldaxysp` ..., and pops them all at exit (`jmp incspN`, `ldy #N / jmp addysp`). Every function is a procedure (tools/survey.mjs: no
// recursion, nothing reachable from the IRQ), so the arguments can live in one set of static cells per function (`<fn>_p<i>`). Rewrite:
//   callee   prologue push -> store of A(:X) into the last cell; `(sp),y` reads/writes of argument bytes -> the cell; the exit pops only what is left over (nothing).
//   caller   each argument push the call consumes -> a store into the callee's cell (pushw / pushwysp become loads), UNLESS a call between the push and the call could reach the callee again
//            (its cells would be overwritten) or the item's origin is ambiguous after a branch merge: then the arguments are copied from the stack to the cells just before the call, and popped.
//            Every other stack offset in the caller is reduced by the bytes of the pushes that no longer exist (`ldy #k` adjusted; all accesses sharing one `ldy` must agree).
// The walk follows the stack depth through every instruction and label (branch targets must agree: cc65's structured code does); a function whose accounting does not balance is reported and left alone.
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
const MJS = join(dirname(fileURLToPath(import.meta.url)), '..');
const ASM = join(MJS, 'asm');
const survey = JSON.parse(readFileSync(join(MJS, 'build/survey.json'), 'utf8'));
const S = new Map(survey.map(f => [f.name, f]));
const PROC_PATH = join(MJS, 'layout/procedures.json');
const procs = JSON.parse(readFileSync(PROC_PATH, 'utf8'));
const convertedSet = new Set(procs.procedures.filter(p => p.converted).map(p => p.name));
const sizeOf = t => /\*/.test(t) ? 2 : /long/.test(t) ? 4 : /char/.test(t) ? 1 : 2;

// ---- reachability (can g, directly or indirectly, call f?) ----
const reachMemo = new Map();
const reaches = (g, f) => {
  const key = g + '>' + f; if (reachMemo.has(key)) return reachMemo.get(key);
  const seen = new Set(), todo = [g]; let hit = false;
  while (todo.length && !hit) { const n = todo.pop(); if (seen.has(n)) continue; seen.add(n); if (n === f) { hit = true; break; } for (const c of S.get(n)?.calls ?? []) todo.push(c); }
  reachMemo.set(key, hit); return hit;
};

// ---- stack helper effects ----
const PUSH = { pusha: 1, pusha0: 2, push0: 2, pushax: 2, pusheax: 4, pushw: 2, pushwysp: 2, pushw0sp: 2 };
const popOfHelper = n => /^incsp(\d)$/.test(n) ? +RegExp.$1 : /^tos.*eax$/.test(n) ? 4 : /^tos.*(ax|a0)$/.test(n) ? 2 : n === 'staspidx' || /^tos[iu]cmp0?$/.test(n) ? 2 : null;
const STACK_READ = { ldaxysp: 'y', ldax0sp: '0' };           // read the word at (sp)+Y-1 (lo), +Y (hi), / at 0, 1
const ACC_OPS = new Set(['lda', 'lax', 'adc', 'sbc', 'cmp', 'and', 'ora', 'eor', 'sta']);
const COND = /^(beq|bne|bcc|bcs|bmi|bpl|bvc|bvs|jeq|jne|jcc|jcs|jmi|jpl|jvc|jvs)$/;

// hand-written asm callees pop their own frame: its size is what their exits pop (incspN, ldy #N / jmp addysp)
const asmPopCache = new Map();
const asmPop = name => {
  if (asmPopCache.has(name)) return asmPopCache.get(name);
  const f = S.get(name); let res = 0;
  if (f && f.kind !== 'C') {
    const L = load(f.mod); const s = L.findIndex(l => l.startsWith(name + ':')); const ns = new Set();
    if (s >= 0) {
      for (let i = s + 1; i < L.length; i++) {
        if (/^!segment/.test(L[i]) && !/CODE/.test(L[i])) break;
        const lm = /^([A-Za-z_]\w*):/.exec(L[i]); if (lm && S.has(lm[1]) && lm[1] !== name) break;
        const m = /^\s+(jmp|jsr)\s+incsp(\d)\b/.exec(L[i]); if (m) ns.add(+m[2]);
        if (/^\s+inc\s+sp\s*(;.*)?$/.test(L[i]) && !/^\s+inc\s+sp\s*(;.*)?$/.test(L[i - 1] ?? '')) {   // a run of `inc sp` (hand-written pop of a word, no carry: the stack is page-aligned there)
          let k = 0; while (/^\s+inc\s+sp\s*(;.*)?$/.test(L[i + k] ?? '')) k++; ns.add(k);
        }
        if (/^\s+jmp\s+addysp\b/.test(L[i])) { const pv = L[i - 1].match(/ldy\s+#(\$?)([0-9a-f]+)/i); if (pv) ns.add(parseInt(pv[2], pv[1] ? 16 : 10)); else ns.add(NaN); }
      }
    }
    if (ns.size > 1 || ns.has(NaN)) res = { ambiguous: [...ns] }; else res = ns.size ? [...ns][0] : 0;
  }
  asmPopCache.set(name, res); return res;
};
// __fastcall__ (the last argument travels in A:X) or cc65's default convention (everything pushed, the callee pops it all): from the signature comment above the .proc
const fastCache = new Map();
const isFast = f => {
  if (f.kind !== 'C') return true;
  if (!fastCache.has(f.name)) { const fr = funcRange(f); let fast = true; if (fr) for (let i = fr.s - 1; i >= Math.max(0, fr.s - 8); i--) if (/__near__.*\(/.test(fr.L[i])) { fast = /__fastcall__/.test(fr.L[i]); break; } fastCache.set(f.name, fast); }
  return fastCache.get(f.name);
};
const EXT_POP = { _gotoxy: 1, _cputsxy: 2 };                  // runtime-library routines (rt/cputs.asm, rt/gotoxy.asm: popa, popa); the other library calls take only A:X
// helpers that leave Y alone (cc65 code relies on it: `ldy #1 / ... jsr asrax2 / adc (sp),y`)
const KEEPS_Y = /^(asl|asr|shr|asle|asre)(ax|eax)\d$|^(incax|decax)\d$|^(negax|negeax|bnega|booleq|boolne|boolge|boollt|boolgt|boolle|axlong|axulong)$/;
const calleePop = name => {                                    // bytes the CALLER's stack loses when it calls `name` (the callee pops its frame; the last argument is in A)
  const c = S.get(name);
  if (convertedSet.has(name)) return 0;                        // arguments are in cells: the caller pushes nothing, the callee pops nothing
  if (!c) return EXT_POP[name] ?? 0;
  if (c.kind === 'C') return c.args.length ? c.args.reduce((n, a) => n + sizeOf(a), 0) - (isFast(c) ? sizeOf(c.args[c.args.length - 1]) : 0) : 0;
  return asmPop(name);
};
const numOf = s => /^\$([0-9a-f]+)$/i.test(s) ? parseInt(s.slice(1), 16) : /^\d+$/.test(s) ? +s : null;
const modCache = new Map();
const load = mod => { if (!modCache.has(mod)) modCache.set(mod, readFileSync(join(ASM, mod + '.asm'), 'latin1').split(/\r?\n/)); return modCache.get(mod); };
const parseLine = raw => {
  const t = raw.replace(/;.*$/, '').trim();
  if (!t) return { kind: 'blank' };
  const lm = /^([A-Za-z_][A-Za-z0-9_]*):$/.exec(t); if (lm) return { kind: 'label', name: lm[1] };
  if (t[0] === '!') return { kind: 'dir', text: t };
  const m = /^(\S+)\s*(.*)$/.exec(t); return { kind: 'ins', op: m[1], arg: m[2].replace(/\s+/g, '') };
};
const funcRange = f => {
  if (f.kind !== 'C') {
    const L = load(f.mod); const s = L.findIndex(l => l.startsWith(f.name + ':')); if (s < 0) return null;
    let e = s + 1;
    for (; e < L.length; e++) {
      if (/^!segment/.test(L[e]) && !/CODE/.test(L[e])) break;
      const lm = /^([A-Za-z_]\w*):/.exec(L[e]); if (lm && S.has(lm[1]) && lm[1] !== f.name) break;
    }
    return { L, s, e: e - 1, asm: true };
  }
  const L = load(f.mod); const s = L.findIndex(l => l.startsWith(f.name + ':\t; .proc')); if (s < 0) return null;
  let e = s; while (e < L.length && !/; \.endproc/.test(L[e])) e++;
  return { L, s, e };
};

// ---- the walk: follow the stack depth through one function ----
// frame: argument sizes (the callee's own frame: items on entry; the prologue push of the last argument is part of it)
function walk(f, fr, frame) {
  const { L, s, e } = fr;
  const errors = [], pushes = new Map(), calls = [], accesses = [], pops = [], exits = [], ydefs = new Map();
  const item = (size, src, kind, extra = {}) => ({ size, src, kind, ...extra });
  let noPrologue = false, fl = null, aVal = null, items = [], y = null, alive = true, code = !!fr.asm, prologueIdx = -1;
  // entry state: the callee's frame, top = last argument (C: pushed by the prologue; asm: stays in A, not on the stack)
  const sizes = frame.sizes;
  for (let i = 0; i < sizes.length; i++) { if (i === sizes.length - 1 && frame.fast) continue; items.unshift(item(sizes[i], null, 'arg', { argIdx: i })); }
  const labelState = new Map();
  const snap = () => ({ items: items.slice(), y });
  const merge = (a, b, where) => {
    if (a.items.length !== b.items.length || a.items.some((it, k) => it.size !== b.items[k].size)) { errors.push(`${where}: stack shapes differ at merge (${a.items.map(i => i.size)} vs ${b.items.map(i => i.size)})`); return a; }
    return { items: a.items.map((it, k) => it === b.items[k] || (it.src === b.items[k].src && it.kind === b.items[k].kind) ? it : item(it.size, null, it.kind === b.items[k].kind ? it.kind : 'tmp', { argIdx: it.argIdx, ambig: true })), y: mergeY(a.y, b.y) };
  };
  const mergeY = (p, q) => {
    if (!p || !q) return null;
    if (p.v !== null && p.v === q.v && p.def === q.def) return p;
    const vs = [...new Set([...(p.vs ?? [p.v]), ...(q.vs ?? [q.v])])].sort((m, n) => m - n);
    return vs.length > 8 ? null : { v: null, vs, def: -2 };
  };
  const toLabel = (name, i) => { const st = snap(); labelState.set(name, labelState.has(name) ? merge(labelState.get(name), st, `L${i + 1}`) : st); };
  const depth = () => items.reduce((n, it) => n + it.size, 0);
  // locate the item holding stack byte k..k+len-1 (offsets from sp); returns {item, off, above}
  const locate = (k, len, i) => {
    let off = 0; for (let n = 0; n < items.length; n++) { const it = items[n]; if (k >= off && k < off + it.size) { if (k + len > off + it.size) { errors.push(`L${i + 1}: access of ${len} bytes at offset ${k} straddles items`); return null; } return { item: it, off: k - off, above: items.slice(0, n) }; } off += it.size; }
    errors.push(`L${i + 1}: access at offset ${k} beyond the stack (depth ${depth()})`); return null;
  };
  const popBytes = (n, i, why) => {
    const region = []; let left = n;
    while (left > 0) { const it = items.shift(); if (!it) { errors.push(`L${i + 1}: ${why} pops ${n} bytes with only ${n - left} on the stack`); return region; } if (it.size > left) { errors.push(`L${i + 1}: ${why} pops into the middle of a ${it.size}-byte item`); items.unshift(it); return region; } region.push(it); left -= it.size; }
    return region;
  };
  const yAccess = (i, lo, len, kind, extra = {}) => {
    if (!y) { errors.push(`L${i + 1}: stack access with unknown Y`); return; }
    if (y.vs) {
      const locs = y.vs.map(v => locate(v + lo, len, i)); if (locs.some(l => !l)) return;
      if (locs.some(l => l.item.kind !== 'arg')) { errors.push(`L${i + 1}: Y has several values (${y.vs}) and one of them is not an argument byte`); return; }
      accesses.push({ idx: i, kind, multi: true, vs: y.vs, locs, len, ydef: -2, ...extra }); return;
    }
    const k = y.v + lo; const loc = locate(k, len, i); if (!loc) return;
    accesses.push({ idx: i, kind, k, len, ...loc, ydef: y.def, ...extra });
    if (y.def >= 0) (ydefs.get(y.def) ?? ydefs.set(y.def, []).get(y.def)).push(i);
  };
  let started = false, first = true, skipTo = -1, stopAt = -1;
  for (let i = s; i <= e && i < L.length; i++) {
    if (i <= skipTo) continue;
    const p = parseLine(L[i]);
    if (p.kind === 'dir') { if (/^!segment/.test(p.text)) { code = /^!segment\s+CODE\b/.test(p.text); } continue; }
    if (p.kind === 'blank' || !code && p.kind !== 'ins') { if (p.kind === 'label' && !code) continue; if (p.kind !== 'ins') continue; }
    if (!code) continue;
    if (p.kind === 'label') {
      fl = null; aVal = null;
      const st = labelState.get(p.name);
      if (!alive) { if (st) { items = st.items.slice(); y = st.y; alive = true; } else if (fr.asm) { stopAt = i; break; } else { errors.push(`L${i + 1}: label ${p.name} entered with no known state after an unconditional jump`); items = []; y = null; alive = true; } }
      else if (st) { const m = merge(snap(), st, `L${i + 1} ${p.name}`); items = m.items.slice(); y = m.y; labelState.set(p.name, snap()); }
      else labelState.set(p.name, snap());
      continue;
    }
    const { op, arg } = p;
    if (process.env.TRACE === f.name) console.log(String(i + 1).padStart(5), "d=" + String(items.reduce((n, it) => n + it.size, 0)).padEnd(3), alive ? "" : "DEAD", op, arg);
    if (!alive) continue;                                          // dead code after an unconditional jump, up to the next label
    if (first) {
      first = false;
      if (frame.fast && sizes.length) {                            // the prologue push of the last argument (if the function keeps it: else it stays in A)
        const want = sizes[sizes.length - 1] === 1 ? 'pusha' : 'pushax';
        if (op === 'jsr' && arg === want) { prologueIdx = i; items.unshift(item(sizes[sizes.length - 1], null, 'arg', { argIdx: sizes.length - 1 })); continue; }
        noPrologue = true;                                         // the last argument is used straight from A: no cell is needed for it
      }
    }
    if (op === 'inc' && arg === 'sp') {                                // a run of `inc sp` pops that many bytes (hand-written asm, page-aligned stack)
      let k = 1; while (/^\s+inc\s+sp\s*(;.*)?$/.test(L[i + k] ?? '')) k++;
      const idxs = []; for (let q = 0; q < k; q++) idxs.push(i + q);
      const region = popBytes(k, i, 'inc sp x' + k); pops.push({ idx: i, op: 'incsp-raw', n: k, region, exit: false, raw: idxs, ydef: -1 }); skipTo = i + k - 1; continue;
    }
    // direct uses of sp other than through (sp),y
    if (/\(sp,x\)/.test(arg) && (op === 'lda' || op === 'sta' || op === 'lax')) {   // cc65 reads/writes stack byte 0 as (sp,x) when X is 0
      const loc = locate(0, 1, i); if (loc) accesses.push({ idx: i, kind: op === 'sta' ? 'write' : 'read', k: 0, len: 1, ...loc, ydef: -1, op, indx: true });
      continue;
    }
    if (/\bsp\b/.test(arg) && !/\(sp\),y/.test(arg)) errors.push(`L${i + 1}: direct use of sp: ${op} ${arg}`);
    // flags / A tracking: after `lda x / bne L` falls through, A is 0; after `cmp #k / bne`, A is k
    if (op === 'bne' || op === 'jne') { if (fl === 'A') aVal = 0; else if (fl && fl.cmp !== undefined) aVal = fl.cmp; }
    if (/^(lda|txa|tya|pla|and|ora|eor|adc|sbc|lax)$/.test(op)) { fl = 'A'; aVal = op === 'lda' && arg[0] === '#' ? numOf(arg.slice(1)) : null; }
    else if (op === 'cmp' && arg[0] === '#') fl = { cmp: numOf(arg.slice(1)) };
    else if (!COND.test(op) && op !== 'jmp') { fl = null; if (/^(jsr|asl|lsr|rol|ror)$/.test(op)) aVal = null; }
    // Y tracking
    if (op === 'ldy' && arg[0] === '#') { const v = /^#\$([0-9a-f]+)$/i.exec(arg) ? parseInt(RegExp.$1, 16) : /^#(\d+)$/.exec(arg) ? +RegExp.$1 : null; y = v === null ? null : { v, def: i }; }
    else if (op === 'iny') { if (y) y = { v: y.v + 1, def: y.def }; }
    else if (op === 'dey') { if (y) y = { v: y.v - 1, def: y.def }; }
    else if (op === 'tay') y = aVal !== null && aVal !== undefined ? { v: aVal, def: -1 } : null;
    else if (op === 'ldy' || op === 'ply') y = null;
    // (sp),y operand accesses
    if (/\(sp\),y/.test(arg)) {
      if (!ACC_OPS.has(op)) errors.push(`L${i + 1}: unsupported stack access ${op} ${arg}`);
      else yAccess(i, 0, 1, op === 'sta' ? 'write' : 'read', { op });
      continue;
    }
    if (op === 'jsr' || op === 'jmp' && !/^[A-Za-z_]\w*_L[0-9A-Fa-f]+$/.test(arg) && !labelState.has(arg) && !findLabelIn(L, s, e, arg)) {
      const tgt = arg;
      if (op === 'jmp' && (/^incsp\d$/.test(tgt) || tgt === 'addysp')) {            // exit through a pop
        let n; if (tgt === 'addysp') { if (!y) { errors.push(`L${i + 1}: addysp with unknown Y`); n = 0; } else n = y.v; } else n = +tgt.slice(5);
        const region = popBytes(n, i, tgt); pops.push({ idx: i, op: tgt, n, region, exit: true, ydef: tgt === 'addysp' ? y?.def : -1 });
        if (items.length) errors.push(`L${i + 1}: exit leaves ${depth()} bytes on the stack`);
        exits.push(i); alive = false; continue;
      }
      if (op === 'jmp') {                                                  // tail call: the callee pops its frame, then returns for us
        let pop = popOfHelper(tgt) ?? calleePop(tgt);
        if (typeof pop === 'object') { errors.push(`L${i + 1}: asm callee ${tgt} pops an ambiguous amount`); pop = 0; }
        const region = popBytes(pop, i, 'tail call ' + tgt); calls.push({ idx: i, callee: tgt, region, pop, tail: true });
        if (items.length) errors.push(`L${i + 1}: tail call leaves ${depth()} bytes on the stack`);
        exits.push(i); alive = false; continue;
      }
      if (tgt in PUSH) {
        if (tgt === 'pushwysp') yAccess(i, -3, 2, 'read', { helper: tgt });
        else if (tgt === 'pushw0sp') { const loc = locate(0, 2, i); if (loc) accesses.push({ idx: i, kind: 'read', k: 0, len: 2, ...loc, ydef: -1, helper: tgt }); }
        const it = item(PUSH[tgt], i, 'tmp', { helper: tgt }); items.unshift(it); pushes.set(i, it); y = null; continue;
      }
      if (tgt === 'ldaxysp') { yAccess(i, -1, 2, 'read', { helper: tgt }); y = y ? { v: y.v - 1, def: y.def } : null; continue; }
      if (tgt === 'ldax0sp') { const loc = locate(0, 2, i); if (loc) accesses.push({ idx: i, kind: 'read', k: 0, len: 2, ...loc, ydef: -1, helper: tgt }); y = { v: 0, def: -1 }; continue; }
      if (tgt === 'addysp' || /^incsp\d$/.test(tgt)) {
        let n; if (tgt === 'addysp') { if (!y) { errors.push(`L${i + 1}: addysp with unknown Y`); n = 0; } else n = y.v; } else n = +tgt.slice(5);
        const region = popBytes(n, i, tgt); pops.push({ idx: i, op: tgt, n, region, exit: false, ydef: tgt === 'addysp' ? y?.def : -1 }); y = null; continue;
      }
      if (/^decsp\d$/.test(tgt)) { items.unshift(item(+tgt.slice(5), null, 'alloc')); y = null; continue; }
      if (tgt === 'toslong' || tgt === 'tosulong') { const top = popBytes(2, i, tgt); items.unshift(item(4, null, 'tmp')); y = null; continue; }   // widens the top word to a long in place
      if (KEEPS_Y.test(tgt)) continue;
      if (tgt === 'ldaidx') continue;                                   // keeps Y
      if (tgt === 'ldaxidx') { if (y && y.v !== null) y = { v: y.v - 1, def: y.def }; else y = null; continue; }
      if (tgt === 'ldaxi') { y = { v: 0, def: -1 }; continue; }
      const pn = popOfHelper(tgt);
      if (pn !== null) { const region = popBytes(pn, i, tgt); pops.push({ idx: i, op: tgt, n: pn, region, exit: false, tos: true, ydef: -1 }); if (tgt !== 'staspidx') y = null; continue; }
      if (tgt === 'subysp') { errors.push(`L${i + 1}: subysp (stack-allocated locals) is not modelled`); continue; }
      // a call
      let pop = calleePop(tgt);
      if (typeof pop === 'object') { errors.push(`L${i + 1}: asm callee ${tgt} pops an ambiguous amount ${pop.ambiguous}`); pop = 0; }
      const region = popBytes(pop, i, `call ${tgt}`);
      calls.push({ idx: i, callee: tgt, region, pop });
      y = null; continue;
    }
    if (COND.test(op)) {
      if (/^incsp\d$/.test(arg) || arg === 'addysp') {
        let n; if (arg === 'addysp') { if (!y) { errors.push(`L${i + 1}: conditional addysp exit with unknown Y`); n = 0; } else n = y.v; } else n = +arg.slice(5);
        if (n !== depth()) errors.push(`L${i + 1}: conditional exit pops ${n} bytes with ${depth()} on the stack`);
        pops.push({ idx: i, op: arg, n, region: items.slice(), exit: true, cond: true, ydef: arg === 'addysp' ? y?.def : -1 });
      } else toLabel(arg, i);
      continue;
    }
    if (op === 'jmp' || op === 'bra') { toLabel(arg, i); alive = false; continue; }
    if (op === 'rts') { if (items.length) errors.push(`L${i + 1}: rts with ${depth()} bytes on the stack`); exits.push(i); alive = false; continue; }
    if (/^(b[a-z]{2})$/.test(op) && !/^(bit|brk)$/.test(op)) { toLabel(arg, i); continue; }
  }
  // an asm function's range may run on into data (no label of ours ends it): the walk stops at the first unreachable label; nothing after it may touch the stack
  if (stopAt >= 0) for (let q = stopAt; q <= e && q < L.length; q++) if (/\bsp\b|\bincsp|\baddysp|\bpush(a|ax|w)|\btos[a-z]/.test(L[q].replace(/;.*$/, ''))) errors.push(`L${q + 1}: stack use after the walk stopped at L${stopAt + 1} (data after the code?)`);
  return { errors, pushes, calls, accesses, pops, exits, ydefs, prologueIdx, noPrologue };
}
const findLabelIn = (L, s, e, name) => { for (let i = s; i <= e; i++) if (L[i].startsWith(name + ':')) return true; return false; };

// the callee's frame, from the survey
const frameOf = f => convertedSet.has(f.name) ? { sizes: [], fast: false } : { sizes: f.args.map(sizeOf), fast: isFast(f) };

const mode = process.argv[2] ?? 'report';
if (mode === "pops") { for (const n of process.argv.slice(3)) console.log(n, JSON.stringify(asmPop(n))); process.exit(0); }
const targets = (process.argv[3] ?? '').split(',').filter(Boolean);
const results = new Map();
for (const f of survey) {
  if (f.kind !== 'C') continue;
  const fr = funcRange(f); if (!fr) { results.set(f.name, { f, errors: ['no .proc range'] }); continue; }
  results.set(f.name, { f, fr, ...walk(f, fr, frameOf(f)) });
}
// ---- hand-written asm callees with stack arguments: their arguments are what the (C) call sites push; the last one is in A ----
const asmSkip = new Map();
{
  const shapes = new Map();
  for (const r of [...results.values()]) for (const c of r.calls ?? []) {
    const g = S.get(c.callee); if (!g || g.kind === 'C' || convertedSet.has(c.callee)) continue;
    const pop = asmPop(c.callee); if (!pop || typeof pop === 'object') continue;
    (shapes.get(c.callee) ?? shapes.set(c.callee, new Set()).get(c.callee)).add(c.region.map(i => i.size).join('+'));
  }
  for (const [name, set] of shapes) {
    const g = S.get(name);
    if (set.size !== 1) { asmSkip.set(name, `call sites push different shapes (${[...set]})`); continue; }
    const bad = g.callers.filter(cn => S.get(cn)?.kind !== 'C');
    if (bad.length) { asmSkip.set(name, `also called from hand-written asm (${bad})`); continue; }
    if (g.addressTaken) { asmSkip.set(name, 'address taken'); continue; }
    g.args = [...[...set][0].split('+').map(Number).reverse().map(n => n === 1 ? 'unsigned char' : 'int'), 'unsigned char'];
    const fr = funcRange(g); if (!fr) { asmSkip.set(name, 'no body found'); continue; }
    results.set(name, { f: g, fr, ...walk(g, fr, frameOf(g)) });
  }
}
if (mode === 'report') {
  for (const [n, why] of asmSkip) console.log(`asm callee ${n}: not a candidate: ${why}`);
  let bad = 0, withArgs = 0;
  for (const r of results.values()) {
    const n = r.f.args.length; if (n) withArgs++;
    if (r.errors.length) { bad++; console.log(`${r.f.name.padEnd(30)} ${r.errors.length} problem(s): ${r.errors.slice(0, 3).join(' | ')}`); }
  }
  console.log(`\n${results.size} C functions walked, ${withArgs} with arguments, ${bad} with stack-model problems`);
  let nCalls = 0, nPush = 0; for (const r of results.values()) { nCalls += r.calls?.length ?? 0; nPush += r.pushes?.size ?? 0; }
  console.log(`${nPush} pushes, ${nCalls} calls modelled`);
}

// =====================================================================================================================
// apply: rewrite the asm
// =====================================================================================================================
if (mode === 'apply' || mode === 'plan') {
  if (mode === 'apply' && process.env.PORTING !== '1') { console.error('procconv apply rewrites mjs/asm/*.asm in place: set PORTING=1'); process.exit(2); }
  const only = new Set(targets);
  const pick = r => r.f.args.length > 0 && !r.errors.length && !r.f.addressTaken && !convertedSet.has(r.f.name) && (!only.size || only.has(r.f.name));
  // TOSC=1: the second kind of removable push -- an expression temporary (pushax/pusha0 ... tosicmp/tossubax/tosaddax) goes into the one cell _tosc and the helper's _c variant (asm/tosc.asm)
  // reads it from there. Only when nothing between the push and the helper can use _tosc: no other such temporary, no call to a function that uses _tosc.
  const tosMode = process.env.TOSC === '1';
  const TOSC_VARIANT = new Set(['tosicmp', 'tosicmp0', 'tossubax', 'tossuba0', 'tosaddax', 'tosadda0']);
  const TOSC_LAY = { label: '_tosc', sizes: [2] };
  const usesTosc = new Set();
  const toConvert = new Set(tosMode ? [] : [...results.values()].filter(pick).map(r => r.f.name));
  // callees before callers, so that "does this callee use _tosc" is known when the caller is decided
  const order = []; { const seen = new Set(); const visit = n => { if (seen.has(n)) return; seen.add(n); for (const c of S.get(n)?.calls ?? []) if (results.has(c)) visit(c); if (results.has(n)) order.push(results.get(n)); }; for (const n of results.keys()) visit(n); }
  const skipped = [...results.values()].filter(r => r.f.args.length && !toConvert.has(r.f.name) && !convertedSet.has(r.f.name) && (!only.size || only.has(r.f.name)));
  for (const r of skipped) console.log(`not converted: ${r.f.name} (${r.errors.length ? r.errors[0] : r.f.addressTaken ? 'address taken' : '?'})`);

  // layout of a converted function's argument block = the image of its stack frame
  const layoutOf = name => {
    const g = S.get(name), gr = results.get(name), sizes = g.args.map(sizeOf), n = sizes.length, fast = isFast(g);
    const off = new Map(); let o = 0;
    for (let i = n - 1; i >= 0; i--) { if (i === n - 1 && fast && gr.noPrologue) continue; off.set(i, o); o += sizes[i]; }
    return { off, size: o, label: name + '_args', sizes };
  };
  const cellRef = (lay, o) => o === 0 ? lay.label : `${lay.label}+${o}`;
  const fmtOff = e => e === 0 ? '' : e > 0 ? '+' + e : String(e);
  const imm = v => '#$' + v.toString(16).toUpperCase().padStart(2, '0');

  const candMap = new Map(); const candsOf = mod => candMap.get(mod) ?? candMap.set(mod, new Set()).get(mod);
  const edits = new Map();          // module -> Map(lineIdx -> string[] | null)
  const editOf = mod => edits.get(mod) ?? edits.set(mod, new Map()).get(mod);
  const summary = [];
  const pendingBad = [];

  for (const r of order) {
    const { f, fr } = r; const { L } = fr; const ed = editOf(f.mod);
    const selfConv = toConvert.has(f.name); const selfLay = selfConv ? layoutOf(f.name) : null;
    let allowRemoval = true;
    for (let attempt = 0; attempt < 2; attempt++) {
      const removed = new Map(), fallback = new Map(), local = new Map();   // item -> {lay,o}; call idx -> [{item,lay,o}]; line edits for this attempt
      const ydel = new Map(), dl = new Map(), cands = new Set();              // ldy line -> new imm; per-access Y deltas; Y instructions the rewrite may leave dead
      const bad = [];
      const setY = (def, v, why) => { if (def < 0) { bad.push(`${why}: Y not set by an ldy #imm`); return; } if (ydel.has(def) && ydel.get(def) !== v) bad.push(`${why}: ldy at L${def + 1} wanted as ${ydel.get(def)} and ${v}`); ydel.set(def, v); };
      const lineOf = i => parseLine(L[i]);
      // ---- 1. which pushes disappear
      for (const c of r.calls) {
        if (!toConvert.has(c.callee)) continue;
        const lay = layoutOf(c.callee), g = S.get(c.callee), n = g.args.length, fast = isFast(g);
        const first = fast ? n - 2 : n - 1;
        if (c.region.length !== first + 1) { bad.push(`call ${c.callee} at L${c.idx + 1} consumes ${c.region.length} items, expected ${first + 1}`); continue; }
        const list = [];
        c.region.forEach((it, t) => {
          const argIdx = first - t; const o = lay.off.get(argIdx);
          const hazard = it.src !== null && r.calls.some(k => k.idx > it.src && k.idx < c.idx && (k.callee === c.callee || reaches(k.callee, c.callee)));
          const ok = allowRemoval && it.src !== null && r.pushes.get(it.src) === it && !it.ambig && it.kind === 'tmp' && !hazard && it.size === lay.sizes[argIdx];
          list.push({ item: it, lay, o, size: it.size, ok });
          if (ok) removed.set(it, { lay, o });
        });
        const fb = list.filter(x => !x.ok); if (fb.length) fallback.set(c.idx, { list, call: c });
      }
      // ---- 1b. expression temporaries into _tosc
      const toscUses = [];
      if (tosMode && allowRemoval && f.kind === 'C') {
        const cand = [];
        for (const pp of r.pops) {
          if (!pp.tos || !TOSC_VARIANT.has(pp.op) || pp.region.length !== 1) continue;
          const it = pp.region[0];
          if (it.src === null || r.pushes.get(it.src) !== it || it.ambig || it.kind !== 'tmp' || it.size !== 2 || !(it.helper === 'pushax' || it.helper === 'pusha0')) continue;
          cand.push({ it, push: it.src, use: pp.idx, pp });
        }
        cand.sort((a, b) => (a.use - a.push) - (b.use - b.push));          // innermost first
        for (const c of cand) {
          if (toscUses.some(a => a.push > c.push && a.push < c.use)) continue;                          // an inner temporary already owns _tosc in that stretch
          const clobbered = r.calls.some(k => k.idx > c.push && k.idx < c.use && (k.callee === 'callax' || [...usesTosc].some(u => k.callee === u || reaches(k.callee, u))));
          if (clobbered) continue;
          toscUses.push(c); removed.set(c.it, { lay: TOSC_LAY, o: 0 });
        }
      }
      const removedBytes = above => above.reduce((n, it) => n + (removed.has(it) ? it.size : 0), 0);
      const cellOf = it => removed.has(it) ? removed.get(it) : (selfConv && it.kind === 'arg' ? { lay: selfLay, o: selfLay.off.get(it.argIdx) } : null);
      const put = (i, lines) => local.set(i, lines);
      // ---- 2. accesses
      for (const a of r.accesses) {
        const raw = L[a.idx]; const p = lineOf(a.idx);
        if (a.multi) {
          if (!selfConv) { bad.push(`L${a.idx + 1}: multi-valued Y in a non-converted function`); continue; }
          const es = a.locs.map((l, k) => selfLay.off.get(l.item.argIdx) + l.off - a.vs[k]);
          if (new Set(es).size !== 1 || a.helper) { bad.push(`L${a.idx + 1}: multi-valued Y with differing frame offsets`); continue; }
          put(a.idx, [`\t${p.op} ${selfLay.label}${fmtOff(es[0])},y`]); continue;
        }
        const cell = cellOf(a.item);
        if (a.helper === 'pushwysp' || a.helper === 'pushw0sp') {            // handled with the push below (needs to know if it is removed)
          continue;
        }
        if (cell) {
          const o = cell.o + a.off;
          if (a.helper === 'ldaxysp') put(a.idx, [`\tldx ${cellRef(cell.lay, o + 1)}`, `\tlda ${cellRef(cell.lay, o)}`, `\tdey ;@y`]);
          else if (a.helper === 'ldax0sp') put(a.idx, [`\tldx ${cellRef(cell.lay, o + 1)}`, `\tlda ${cellRef(cell.lay, o)}`, `\tldy #$00 ;@y`]);
          else put(a.idx, [`\t${p.op} ${cellRef(cell.lay, o)}`]);
          if (a.ydef >= 0) { cands.add(a.ydef); for (let q = a.ydef + 1; q < a.idx; q++) if (/^\s+(iny|dey)\s*(;.*)?$/.test(L[q])) cands.add(q); }
        } else {
          const d = removedBytes(a.above);
          if (d) { if (a.helper === 'ldax0sp' || a.indx) bad.push(`L${a.idx + 1}: offset-0 access needs adjusting`); else setY(a.ydef, null, `L${a.idx + 1}`); dl.set(a, d); }
        }
      }
      // Y adjustments: gather deltas per ldy line
      const ydelta = new Map();
      for (const [a, d] of dl) { const prev = ydelta.get(a.ydef); if (prev !== undefined && prev !== d) bad.push(`ldy at L${a.ydef + 1}: accesses need different adjustments (${prev}, ${d})`); ydelta.set(a.ydef, d); }
      // ---- 3. pushes
      for (const [idx, it] of r.pushes) {
        const p = lineOf(idx); const rem = removed.get(it);
        const acc = r.accesses.find(a => a.idx === idx && (a.helper === 'pushwysp' || a.helper === 'pushw0sp'));
        if (!rem && !acc) continue;                                           // an ordinary push that stays
        const srcCell = acc ? cellOf(acc.item) : null;
        if (acc && !rem) {                                                    // kept push of a word taken from the stack
          if (srcCell) put(idx, [`\tldx ${cellRef(srcCell.lay, srcCell.o + acc.off + 1)}`, `\tlda ${cellRef(srcCell.lay, srcCell.o + acc.off)}`, `\tjsr pushax`]);
          else { const d = removedBytes(acc.above); if (d && p.arg !== undefined && p.op === 'jsr' && it.helper === 'pushwysp') { if (acc.ydef < 0) bad.push(`L${idx + 1}: pushwysp Y not from ldy #imm`); else { const prev = ydelta.get(acc.ydef); if (prev !== undefined && prev !== d) bad.push(`ldy at L${acc.ydef + 1}: needs ${prev} and ${d}`); ydelta.set(acc.ydef, d); } } }
          continue;
        }
        const dst = (b) => cellRef(rem.lay, rem.o + b);
        let lines;
        switch (it.helper) {
          case 'pusha': lines = [`\tsta ${dst(0)}`]; break;
          case 'pusha0': lines = [`\tldx #$00`, `\tsta ${dst(0)}`, `\tstx ${dst(1)}`]; break;
          case 'push0': lines = [`\tlda #$00`, `\ttax`, `\tsta ${dst(0)}`, `\tsta ${dst(1)}`]; break;
          case 'pushax': lines = [`\tsta ${dst(0)}`, `\tstx ${dst(1)}`]; break;
          case 'pusheax': lines = [`\tsta ${dst(0)}`, `\tstx ${dst(1)}`, `\tldy sreg`, `\tsty ${dst(2)}`, `\tldy sreg+1`, `\tsty ${dst(3)}`]; break;
          case 'pushw': lines = [`\tsta ptr1`, `\tstx ptr1+1`, `\tldy #$01`, `\tlda (ptr1),y`, `\tsta ${dst(1)}`, `\ttax`, `\tdey`, `\tlda (ptr1),y`, `\tsta ${dst(0)}`]; break;
          case 'pushwysp': case 'pushw0sp':
            if (srcCell) lines = [`\tldx ${cellRef(srcCell.lay, srcCell.o + acc.off + 1)}`, `\tlda ${cellRef(srcCell.lay, srcCell.o + acc.off)}`, `\tsta ${dst(0)}`, `\tstx ${dst(1)}`];
            else { const k = acc.k - removedBytes(acc.above); lines = [`\tldy ${imm(k + 1)}`, `\tlda (sp),y`, `\ttax`, `\tdey`, `\tlda (sp),y`, `\tsta ${dst(0)}`, `\tstx ${dst(1)}`]; }
            break;
          default: bad.push(`L${idx + 1}: cannot redirect ${it.helper}`);
        }
        if (lines) put(idx, lines);
      }
      // ---- 4. calls with arguments that stay on the stack: copy them into the cells and pop
      for (const [idx, { list, call }] of fallback) {
        const rest = list.filter(x => !x.ok); let above = 0; const lines = [`\tpha`];
        for (const x of rest) { for (let b = 0; b < x.size; b++) lines.push(`\tldy ${imm(above + b)}`, `\tlda (sp),y`, `\tsta ${cellRef(x.lay, x.o + b)}`); above += x.size; }
        lines.push(`\tpla`); if (above <= 8) lines.push(`\tjsr incsp${above}`); else lines.push(`\tldy ${imm(above)}`, `\tjsr addysp`);
        const cur = local.get(idx) ?? [L[idx]]; put(idx, [...lines, ...cur]);
      }
      // ---- 5. the callee side: prologue, exits
      if (selfConv) {
        if (r.prologueIdx >= 0) { const sz = selfLay.sizes[selfLay.sizes.length - 1]; put(r.prologueIdx, sz === 1 ? [`\tsta ${selfLay.label}`] : [`\tsta ${selfLay.label}`, `\tstx ${selfLay.label}+1`]); }
        for (const pp of r.pops) {
          if (pp.raw) {                                                         // a run of inc sp (hand-written pop): all of it was the arguments
            if (pp.region.reduce((n, it) => n + (it.kind === 'arg' ? it.size : 0), 0) !== pp.n) bad.push(`L${pp.idx + 1}: inc sp run pops more than the arguments`);
            else for (const q of pp.raw) put(q, []);
            continue;
          }
          if (!pp.exit) continue;
          const argBytes = pp.region.reduce((n, it) => n + (it.kind === 'arg' ? it.size : 0), 0);
          const n2 = pp.n - argBytes; const p = lineOf(pp.idx);
          if (pp.cond) {
            if (n2 === 0) put(pp.idx, [`\t${p.op} ${f.name}_ret`]);
            else put(pp.idx, [`\t${p.op} ${n2 <= 8 ? 'incsp' + n2 : 'addysp'}`]);
            if (n2 > 8) bad.push(`L${pp.idx + 1}: conditional exit popping ${n2}`);
          } else if (pp.op === 'addysp') { if (n2 === 0) put(pp.idx, [`\trts`]); else setY2(pp.ydef, n2); }
          else { const tail = p.op === 'jmp'; if (n2 === 0) put(pp.idx, tail ? [`\trts`] : []); else put(pp.idx, [`\t${p.op} incsp${n2}`]); }
        }
      }
      for (const c of toscUses) put(c.use, [`\tjsr ${c.pp.op}_c`]);                  // the helper's variant that reads _tosc
      function setY2(def, v) { if (def < 0) { bad.push('exit addysp: Y not from ldy #imm'); return; } ydelta.set(def, { abs: v }); }
      // ---- 6. ldy adjustments become edits
      for (const [def, d] of ydelta) {
        const p = lineOf(def); const m = /^#(\$?)([0-9a-f]+)$/i.exec(p.arg); if (!m) { bad.push(`ldy L${def + 1}: not an immediate`); continue; }
        const old = parseInt(m[2], m[1] ? 16 : 10); const nv = typeof d === 'object' ? d.abs : old - d; if (nv < 0) { bad.push(`ldy L${def + 1}: would be negative`); continue; }
        if (!local.has(def)) local.set(def, [`\tldy ${imm(nv)}`]);
      }
      if (bad.length && allowRemoval && attempt === 0 && (removed.size || fallback.size)) { allowRemoval = false; r.retryNote = bad.slice(0, 2); continue; }
      if (bad.length) { pendingBad.push(`${f.name}: ${bad.slice(0, 3).join(' | ')}`); break; }
      for (const [i, lines] of local) ed.set(i, lines);
      for (const i of cands) candsOf(f.mod).add(i);
      for (const pp of r.pops) if (selfConv && pp.exit && pp.ydef >= 0) candsOf(f.mod).add(pp.ydef);
      // cond-exit return label (appended before .endproc)
      if (selfConv && r.pops.some(pp => pp.cond)) ed.set(fr.e, fr.asm ? [L[fr.e], `${f.name}_ret:`, `\trts`] : [`${f.name}_ret:`, `\trts`, L[fr.e]]);
      if (toscUses.length) usesTosc.add(f.name);
      summary.push({ name: f.name, conv: selfConv, removed: removed.size, fallback: fallback.size, tosc: toscUses.length, retry: !!r.retryNote });
      break;
    }
  }
  if (pendingBad.length) { console.log('\nPROBLEMS (nothing written):'); for (const b of pendingBad) console.log('  ' + b); process.exit(1); }

  // ---- apply the edits, add the cell blocks, drop dead Y work ----
  const outFiles = new Map();
  for (const [mod, ed] of edits) {
    const L = load(mod); const out = [];
    const cm = candMap.get(mod) ?? new Set(); const mark = l => /^\t(ldy #[^;]*|iny|dey)\s*$/.test(l) ? l + ' ;@y' : l;
    for (let i = 0; i < L.length; i++) { if (ed.has(i)) out.push(...ed.get(i).map(l => cm.has(i) ? mark(l) : l)); else out.push(cm.has(i) ? mark(L[i]) : L[i]); }
    outFiles.set(mod, out);
  }
  // cells
  for (const name of toConvert) {
    const f = S.get(name), lay = layoutOf(name), out = outFiles.get(f.mod) ?? (outFiles.set(f.mod, load(f.mod).slice()), outFiles.get(f.mod));
    if (!lay.size) continue;
    out.push('', '!segment BSS', `; ${name}: its arguments (the image of the stack frame it used to have; the last argument first). A procedure: not recursive, not run from an interrupt.`, `${lay.label}:`, `\t!fill ${lay.size}, $00`);
  }
  // dead Y elimination over the rewritten functions
  let yGone = 0;
  const Y_IN = new Set(['addysp', 'ldaxysp', 'ldaxidx', 'ldaidx', 'pushwysp', 'staspidx', 'incaxy', 'decaxy', 'subysp']);
  const FLAG_READ = /^(beq|bne|bcc|bcs|bmi|bpl|bvc|bvs|jeq|jne|jcc|jcs|jmi|jpl|jvc|jvs|php)$/;
  const FLAG_SET = /^(lda|ldx|ldy|lax|and|ora|eor|cmp|cpx|cpy|adc|sbc|inc|dec|inx|dex|iny|dey|asl|lsr|rol|ror|tax|tay|txa|tya|pla|bit|jsr|rts|jmp|plp)$/;
  for (const [mod, out] of outFiles) {
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < out.length; i++) {
        if (!/;@y$/.test(out[i])) continue;
        let ySt = null, fSt = null;
        for (let j = i + 1; j < out.length && !(ySt && fSt); j++) {
          const q = parseLine(out[j]);
          if (q.kind === 'label') { if (!ySt) ySt = 'read'; break; }
          if (q.kind === 'dir') { if (!ySt) ySt = 'read'; break; }
          if (q.kind !== 'ins') continue;
          const { op, arg } = q;
          if (!fSt && FLAG_READ.test(op)) { fSt = 'read'; break; }
          if (!ySt) {
            if (/,y\b|\),y/.test(arg) || /^(tya|sty|cpy|iny|dey)$/.test(op)) { ySt = 'read'; break; }
            if (op === 'jsr' && Y_IN.has(arg)) { ySt = 'read'; break; }
            if (op === 'jmp') { ySt = (arg === 'addysp' || /_L[0-9A-F]+$/.test(arg) || /^[a-z]/.test(arg) && arg !== 'rts') && !/^_/.test(arg) ? 'read' : 'dead'; }
            else if (op === 'rts') ySt = 'dead';
            else if (op === 'ldy' || op === 'tay' || op === 'plp') ySt = 'dead';
            else if (op === 'jsr' && !KEEPS_Y.test(arg) && !/^(ldaidx)$/.test(arg)) ySt = 'dead';
            else if (COND.test(op) || /^b[a-z]{2}$/.test(op)) { ySt = 'read'; break; }
          }
          if (!fSt && FLAG_SET.test(op)) fSt = 'set';
        }
        if (ySt === 'dead' && fSt === 'set') { out.splice(i, 1); i--; changed = true; yGone++; }
      }
    }
    for (let i = 0; i < out.length; i++) out[i] = out[i].replace(/ ;@y$/, '');
  }
  console.log(`\n${toConvert.size} function(s) to convert; ${summary.filter(s => s.removed || s.fallback).length} caller function(s) change; ${yGone} dead Y instructions removed`);
  let nRem = 0, nFb = 0; for (const s of summary) { nRem += s.removed; nFb += s.fallback; }
  console.log(`pushes redirected into cells: ${nRem}; calls that copy-and-pop instead: ${nFb}; expression temporaries into _tosc: ${summary.reduce((n, s) => n + (s.tosc ?? 0), 0)}`);
  for (const s of summary.filter(s => s.retry)) console.log(`  (${s.name}: removals given up because of ${results.get(s.name).retryNote.join(' | ')})`);
  if (mode === 'apply') {
    for (const [mod, out] of outFiles) writeFileSync(join(ASM, mod + '.asm'), out.join('\n'), 'latin1');
    for (const p of procs.procedures) if (toConvert.has(p.name)) p.converted = true;
    writeFileSync(PROC_PATH, JSON.stringify(procs, null, 1));
    console.log('written: ' + [...outFiles.keys()].join(' '));
  }
}

if (mode === 'asmlist') {                                        // hand-written asm routines that take stack arguments: pop size, the shapes their call sites push, and how many sites
  const rows = new Map();
  for (const r of results.values()) for (const c of r.calls ?? []) {
    const g = S.get(c.callee); if (!g || g.kind === 'C') continue; const pop = asmPop(c.callee); if (!pop || typeof pop === 'object') continue;
    const row = rows.get(c.callee) ?? rows.set(c.callee, { name: c.callee, mod: g.mod, pop, sites: 0, shapes: new Map(), srcs: 0 }).get(c.callee);
    row.sites++; const sh = c.region.map(i => i.size).join('+'); row.shapes.set(sh, (row.shapes.get(sh) ?? 0) + 1);
  }
  console.log('routine                 module        pop sites  shapes of the stack arguments at the call sites');
  for (const row of [...rows.values()].sort((a, b) => b.sites - a.sites)) console.log(row.name.padEnd(24), row.mod.padEnd(13), String(row.pop).padStart(3), String(row.sites).padStart(5), '  ', [...row.shapes].map(([s, n]) => `${s}x${n}`).join(' '));
}

if (mode === 'tospairs') {                                       // which pushes are consumed by which tos* helper, and what lies between them
  const rows = new Map();
  for (const r of results.values()) {
    if (r.f.kind !== 'C') continue;
    const L = r.fr.L;
    // re-walk is not needed: pushes are items; find their consumers by simulating the model again would duplicate the walk, so pair them textually with the walk's depth: use accesses/pops lists
    for (const pp of r.pops ?? []) {}
  }
  console.log('(see procconv tos mode)');
}

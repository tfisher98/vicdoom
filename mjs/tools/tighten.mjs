// tighten.mjs -- peephole clean-up of the compiled modules that saves bytes and never costs cycles.
//   node mjs/tools/tighten.mjs          report
//   PORTING=1 node mjs/tools/tighten.mjs apply
// 1. dead Y work: `ldy #imm`, `iny`, `dey` whose Y is never read afterwards (on any path) and whose N/Z flags nobody tests before they are set again. A backward liveness analysis over the
//    function's control-flow graph (branches, labels, tail jumps). A call clobbers Y (cc65 never passes anything in Y), except the runtime helpers that take Y as an input.
// 2. `jsr X` followed by `rts` (no label between) -> `jmp X`: one byte and six cycles less. The rts goes too when nothing else jumps to it.
import { readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
const MJS = join(dirname(fileURLToPath(import.meta.url)), '..');
const C_MODULES = ['vicdoom', 'p_enemy', 'display_geometry', 'menu', 'automap', 'summary', 'display_screen_c', 'core_system_c'];
const APPLY = process.argv[2] === 'apply';
const ONLY = process.env.ONLY ?? 'y,tail,reload';
if (APPLY && process.env.PORTING !== '1') { console.error('apply rewrites mjs/asm/*.asm: set PORTING=1'); process.exit(2); }
const COND = /^(beq|bne|bcc|bcs|bmi|bpl|bvc|bvs|jeq|jne|jcc|jcs|jmi|jpl|jvc|jvs)$/;
const NZ_SET = /^(lda|ldx|ldy|lax|and|ora|eor|adc|sbc|cmp|cpx|cpy|inc|dec|inx|dex|iny|dey|asl|lsr|rol|ror|tax|tay|txa|tya|tsx|pla|bit|plp)$/;
const Y_IN = new Set(['addysp', 'ldaxysp', 'ldaxidx', 'ldaidx', 'pushwysp', 'staspidx', 'incaxy', 'decaxy', 'subysp', 'addysp1', 'laddeq']);
const KEEPS_Y = /^(asl|asr|shr|asle|asre)(ax|eax)\d$|^(incax|decax)\d$|^(negax|negeax|bnega|booleq|boolne|boolge|boollt|boolgt|boolle|axlong|axulong|ldaidx)$/;
const parse = raw => {
  const t = raw.replace(/;.*$/, '').trim();
  if (!t) return { k: 'blank' };
  const lm = /^([A-Za-z_][A-Za-z0-9_]*):$/.exec(t); if (lm) return { k: 'label', name: lm[1] };
  if (t[0] === '!') return { k: 'dir', t };
  const m = /^(\S+)\s*(.*)$/.exec(t); return { k: 'ins', op: m[1], arg: m[2].replace(/\s+/g, '') };
};
const totals = { y: 0, reload: 0, tail: 0, bytes: 0, cycles: 0 };
for (const mod of C_MODULES) {
  const path = join(MJS, 'asm', mod + '.asm');
  const L = readFileSync(path, 'latin1').split(/\r?\n/);
  const drop = new Set();                                       // line indices to delete
  const repl = new Map();                                       // line index -> replacement text
  let s = 0;
  while (s < L.length) {
    if (!/; \.proc/.test(L[s]) || !/^[A-Za-z_]\w*:/.test(L[s])) { s++; continue; }
    let e = s; while (e < L.length && !/; \.endproc/.test(L[e])) e++;
    // instructions of the CODE part, in order; labels attach to the next instruction
    const ins = []; const labelAt = new Map(); let code = false, pend = [];
    for (let i = s; i < e; i++) {
      const p = parse(L[i]);
      if (p.k === 'dir') { if (/^!segment/.test(p.t)) code = /^!segment\s+CODE\b/.test(p.t); continue; }
      if (!code) continue;
      if (p.k === 'label') { pend.push(p.name); continue; }
      if (p.k !== 'ins') continue;
      for (const n of pend) labelAt.set(n, ins.length);
      ins.push({ i, op: p.op, arg: p.arg, labels: pend }); pend = [];
    }
    const n = ins.length;
    const succ = ins.map((x, k) => {
      const out = [];
      if (x.op === 'rts') return out;
      if (x.op === 'jmp') { const t = labelAt.get(x.arg); if (t !== undefined) out.push(t); return out; }
      if (COND.test(x.op)) { const t = labelAt.get(x.arg); if (t !== undefined) out.push(t); if (k + 1 < n) out.push(k + 1); return out; }
      if (k + 1 < n) out.push(k + 1);
      return out;
    });
    // does an instruction leave the function (so Y / flags are dead after it, except a pop helper that reads Y)?
    const yRead = x => /,y\b|\),y/.test(x.arg) || /^(tya|sty|cpy)$/.test(x.op) || ((x.op === 'jsr' || x.op === 'jmp' || COND.test(x.op)) && Y_IN.has(x.arg));
    const yKill = x => x.op === 'ldy' || x.op === 'tay' || x.op === 'plp' || (x.op === 'jsr' && !Y_IN.has(x.arg) && !KEEPS_Y.test(x.arg));
    const nzRead = x => COND.test(x.op) || x.op === 'php';
    const nzKill = x => NZ_SET.test(x.op) || x.op === 'jsr';
    const inY = new Array(n).fill(false), inF = new Array(n).fill(false);
    for (let changed = true; changed;) {
      changed = false;
      for (let k = n - 1; k >= 0; k--) {
        const x = ins[k]; let oy = false, of = false;
        for (const t of succ[k]) { oy ||= inY[t]; of ||= inF[t]; }
        // a branch to a helper that pops (jne incsp1) or a jmp to one: exits; addysp reads Y
        const exitsYRead = (x.op === 'jmp' || COND.test(x.op)) && Y_IN.has(x.arg);
        let iy, iff;
        if (x.op === 'iny' || x.op === 'dey') { iy = oy; iff = of && false; iff = nzRead(x) ? true : false; }
        else { iy = yRead(x) || exitsYRead || (oy && !yKill(x)); iff = nzRead(x) || (of && !nzKill(x)); }
        if (x.op === 'iny' || x.op === 'dey') { iy = oy || false; iff = false; }
        if (iy !== inY[k] || iff !== inF[k]) { inY[k] = iy; inF[k] = iff; changed = true; }
      }
    }
    for (let k = 0; k < n; k++) {
      const x = ins[k]; if (!(x.op === 'iny' || x.op === 'dey' || (x.op === 'ldy' && x.arg[0] === '#'))) continue;
      let oy = false, of = false; for (const t of succ[k]) { oy ||= inY[t]; of ||= inF[t]; }
      if (ONLY.includes('y') && !oy && !of && !x.labels.length) { drop.add(x.i); totals.y++; if (process.env.SHOW) console.log(mod + ':' + (x.i + 1), L[x.i].trim(), '|', ins[k + 1]?.op, ins[k + 1]?.arg, '|', ins[k + 2]?.op, ins[k + 2]?.arg); totals.bytes += x.op === 'ldy' ? 2 : 1; totals.cycles += 2; }
      else if (!oy && !of && x.labels.length) { /* a labelled instruction: keep the label, drop the instruction when the next is on the fall-through path */ }
    }
    // jsr X ; rts  ->  jmp X
    for (let k = 0; k + 1 < n; k++) {
      const x = ins[k], nx = ins[k + 1];
      if (!ONLY.includes('tail') || x.op !== 'jsr' || nx.op !== 'rts' || nx.labels.length || drop.has(x.i) || drop.has(nx.i)) continue;
      if (/^(incsp\d|addysp|decsp\d)$/.test(x.arg)) continue;   // handled elsewhere / modelled as pops
      repl.set(x.i, L[x.i].replace(/\bjsr\b/, 'jmp')); drop.add(nx.i); totals.tail++; totals.bytes += 1; totals.cycles += 6;
    }
    // sta m ; lda m  ->  sta m   when nothing jumps to the lda and nobody tests the flags the lda would set (A already holds the value)
    for (let k = 0; k + 1 < n; k++) {
      const x = ins[k], nx = ins[k + 1];
      if (!ONLY.includes('reload') || x.op !== 'sta' || nx.op !== 'lda' || x.arg !== nx.arg || nx.labels.length || drop.has(x.i) || drop.has(nx.i)) continue;
      if (/[,(#$]/.test(x.arg)) continue;                         // plain symbols only: no indexing, no immediates, no I/O addresses
      let of = false; for (const t of succ[k + 1]) of ||= inF[t];
      if (of) continue;
      drop.add(nx.i); totals.reload++; totals.bytes += 3; totals.cycles += 4;
    }
    s = e + 1;
  }
  if (APPLY && (drop.size || repl.size)) writeFileSync(path, L.map((l, i) => repl.get(i) ?? l).filter((_, i) => !drop.has(i)).join('\n'), 'latin1');
}
console.log(`dead Y instructions: ${totals.y}; jsr+rts -> jmp: ${totals.tail}; sta+lda reloads: ${totals.reload}; bytes saved ${totals.bytes}; static cycles saved ${totals.cycles}`);

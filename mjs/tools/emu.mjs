// emu.mjs -- a 6502 for running routines of the game from a memory dump, off the machine: every legal opcode (binary mode only) and the illegal ones this program uses
// (lax, sax, dcp, isc, slo, sre, rla, rra, anc, alr, arr, axs/sbx, dop/top). Decoded from the assembler's own opcode table, so the two cannot disagree.
//   const cpu = new CPU(mem /* Uint8Array(65536) */);  cpu.pc = addr;  cpu.run([stopPc...], maxSteps, onStep?)   cpu.cycles is not counted
// A JSR/RTS call is stopped by pushing (stop - 1) first:  cpu.push((stop - 1) >> 8); cpu.push((stop - 1) & 255); cpu.pc = routine; cpu.run([stop]).
import { OPS_BY_CODE } from './opcodes.mjs';
const SIZE = { imp: 1, acc: 1, imm: 2, zp: 2, zpx: 2, zpy: 2, indx: 2, indy: 2, rel: 2, abs: 3, absx: 3, absy: 3, ind: 3 };

export class CPU {
  constructor(mem) { this.m = mem; this.a = this.x = this.y = 0; this.sp = 0xff; this.pc = 0; this.c = this.z = this.n = this.v = this.d = 0; this.i = 1; this.cycles = 0; }
  rd(a) { return this.m[a & 0xffff]; }
  wr(a, v) { this.m[a & 0xffff] = v & 255; }
  w16(a) { return this.rd(a) | this.rd(a + 1) << 8; }
  push(v) { this.wr(0x100 + this.sp, v); this.sp = (this.sp - 1) & 255; }
  pull() { this.sp = (this.sp + 1) & 255; return this.rd(0x100 + this.sp); }
  nz(v) { v &= 255; this.z = v === 0 ? 1 : 0; this.n = v >> 7; return v; }
  get p() { return this.c | this.z << 1 | this.i << 2 | this.d << 3 | 0x30 | this.v << 6 | this.n << 7; }
  set p(v) { this.c = v & 1; this.z = v >> 1 & 1; this.i = v >> 2 & 1; this.d = v >> 3 & 1; this.v = v >> 6 & 1; this.n = v >> 7 & 1; }
  ea(mode, pc) {
    const b = this.rd(pc + 1);
    switch (mode) {
      case 'zp': return b; case 'zpx': return (b + this.x) & 255; case 'zpy': return (b + this.y) & 255;
      case 'abs': return this.w16(pc + 1); case 'absx': return (this.w16(pc + 1) + this.x) & 0xffff; case 'absy': return (this.w16(pc + 1) + this.y) & 0xffff;
      case 'indx': { const z = (b + this.x) & 255; return this.rd(z) | this.rd((z + 1) & 255) << 8; }
      case 'indy': return ((this.rd(b) | this.rd((b + 1) & 255) << 8) + this.y) & 0xffff;
    }
    throw new Error('ea ' + mode);
  }
  adc(v) { const s = this.a + v + this.c; this.v = (~(this.a ^ v) & (this.a ^ s) & 0x80) ? 1 : 0; this.c = s > 255 ? 1 : 0; this.a = this.nz(s); }
  cmp(r, v) { const t = r - v; this.c = t >= 0 ? 1 : 0; this.nz(t); }
  step() {
    const pc = this.pc, op = this.rd(pc), o = OPS_BY_CODE[op];
    if (!o) throw new Error(`unknown opcode $${op.toString(16)} at $${pc.toString(16)}`);
    const { mn, mode } = o; let next = pc + SIZE[mode];
    const addr = (mode === 'imp' || mode === 'acc' || mode === 'imm' || mode === 'rel' || mode === 'ind') ? null : this.ea(mode, pc);
    // cycle accounting: page crossing of the indexed read modes, branch taken / crossing
    let taken = 0, crossed = 0;
    if (mode === 'absx' || mode === 'absy') { const b = this.w16(pc + 1); crossed = ((b & 255) + (mode === 'absx' ? this.x : this.y)) > 255 ? 1 : 0; }
    else if (mode === 'indy') { const z = this.rd(pc + 1); crossed = (this.rd(z) + this.y) > 255 ? 1 : 0; }
    const val = () => (mode === 'imm' ? this.rd(pc + 1) : mode === 'acc' ? this.a : this.rd(addr));
    const store = v => { if (mode === 'acc') this.a = v & 255; else { if (this.rmwDummy) this.wr(addr, this.rd(addr)); this.wr(addr, v); } };   // rmwDummy: the real chip sees the old value written back first (asl $d019 acknowledges with it)
    const br = cond => { if (cond) { taken = 1; const off = (this.rd(pc + 1) << 24) >> 24; next = (pc + 2 + off) & 0xffff; crossed = ((pc + 2) & 0xff00) !== (next & 0xff00) ? 1 : 0; } };
    switch (mn) {
      case 'lda': this.a = this.nz(val()); break; case 'ldx': this.x = this.nz(val()); break; case 'ldy': this.y = this.nz(val()); break;
      case 'sta': this.wr(addr, this.a); break; case 'stx': this.wr(addr, this.x); break; case 'sty': this.wr(addr, this.y); break;
      case 'tax': this.x = this.nz(this.a); break; case 'tay': this.y = this.nz(this.a); break; case 'txa': this.a = this.nz(this.x); break; case 'tya': this.a = this.nz(this.y); break;
      case 'tsx': this.x = this.nz(this.sp); break; case 'txs': this.sp = this.x; break;
      case 'pha': this.push(this.a); break; case 'pla': this.a = this.nz(this.pull()); break; case 'php': this.push(this.p); break; case 'plp': this.p = this.pull(); break;
      case 'and': this.a = this.nz(this.a & val()); break; case 'ora': this.a = this.nz(this.a | val()); break; case 'eor': this.a = this.nz(this.a ^ val()); break;
      case 'adc': this.adc(val()); break; case 'sbc': this.adc(val() ^ 255); break;
      case 'cmp': this.cmp(this.a, val()); break; case 'cpx': this.cmp(this.x, val()); break; case 'cpy': this.cmp(this.y, val()); break;
      case 'inc': store(this.nz(val() + 1)); break; case 'dec': store(this.nz(val() - 1)); break;
      case 'inx': this.x = this.nz(this.x + 1); break; case 'iny': this.y = this.nz(this.y + 1); break; case 'dex': this.x = this.nz(this.x - 1); break; case 'dey': this.y = this.nz(this.y - 1); break;
      case 'asl': { const v = val(); this.c = v >> 7; store(this.nz(v << 1)); break; } case 'lsr': { const v = val(); this.c = v & 1; store(this.nz(v >> 1)); break; }
      case 'rol': { const v = val(); const r = (v << 1 | this.c) & 255; this.c = v >> 7; store(this.nz(r)); break; } case 'ror': { const v = val(); const r = (v >> 1 | this.c << 7) & 255; this.c = v & 1; store(this.nz(r)); break; }
      case 'bit': { const v = val(); this.z = (this.a & v) === 0 ? 1 : 0; this.n = v >> 7; this.v = v >> 6 & 1; break; }
      case 'jmp': next = mode === 'ind' ? (() => { const a = this.w16(pc + 1); return this.rd(a) | this.rd((a & 0xff00) | ((a + 1) & 0xff)) << 8; })() : this.w16(pc + 1); break;
      case 'jsr': { const r = pc + 2; this.push(r >> 8); this.push(r & 255); next = this.w16(pc + 1); break; }
      case 'rts': { const l = this.pull(), h = this.pull(); next = ((h << 8 | l) + 1) & 0xffff; break; }
      case 'rti': { this.p = this.pull(); const l = this.pull(), h = this.pull(); next = h << 8 | l; break; }
      case 'brk': throw new Error(`brk at $${pc.toString(16)}`);
      case 'bpl': br(!this.n); break; case 'bmi': br(this.n); break; case 'bvc': br(!this.v); break; case 'bvs': br(this.v); break;
      case 'bcc': br(!this.c); break; case 'bcs': br(this.c); break; case 'bne': br(!this.z); break; case 'beq': br(this.z); break;
      case 'clc': this.c = 0; break; case 'sec': this.c = 1; break; case 'cli': this.i = 0; break; case 'sei': this.i = 1; break; case 'clv': this.v = 0; break; case 'cld': this.d = 0; break; case 'sed': this.d = 1; break;
      case 'nop': case 'dop': case 'top': break;
      // illegal
      case 'lax': this.a = this.x = this.nz(val()); break; case 'sax': this.wr(addr, this.a & this.x); break;
      case 'dcp': { const v = (val() - 1) & 255; this.wr(addr, v); this.cmp(this.a, v); break; } case 'isc': { const v = (val() + 1) & 255; this.wr(addr, v); this.adc(v ^ 255); break; }
      case 'slo': { const v = val(); this.c = v >> 7; const r = (v << 1) & 255; this.wr(addr, r); this.a = this.nz(this.a | r); break; } case 'sre': { const v = val(); this.c = v & 1; const r = v >> 1; this.wr(addr, r); this.a = this.nz(this.a ^ r); break; }
      case 'rla': { const v = val(); const r = (v << 1 | this.c) & 255; this.c = v >> 7; this.wr(addr, r); this.a = this.nz(this.a & r); break; } case 'rra': { const v = val(); const r = (v >> 1 | this.c << 7) & 255; this.c = v & 1; this.wr(addr, r); this.adc(r); break; }
      case 'anc': this.a = this.nz(this.a & val()); this.c = this.n; break; case 'alr': { const v = this.a & val(); this.c = v & 1; this.a = this.nz(v >> 1); break; }
      case 'arr': { const v = this.a & val(); this.a = this.nz((v >> 1 | this.c << 7) & 255); this.c = this.a >> 6 & 1; this.v = (this.a >> 6 ^ this.a >> 5) & 1; break; }
      case 'axs': case 'sbx': { const t = (this.a & this.x) - val(); this.c = t >= 0 ? 1 : 0; this.x = this.nz(t); break; }
      default: throw new Error(`unimplemented ${mn} at $${pc.toString(16)}`);
    }
    this.cycles += cyc(mn, mode, crossed, taken);
    this.pc = next & 0xffff;
  }
  run(stops, max = 5e6, onStep) { const S = new Set(stops); for (let n = 0; n < max; n++) { if (S.has(this.pc)) return n; onStep?.(this); this.step(); } throw new Error(`no stop in ${max} steps, pc $${this.pc.toString(16)}`); }
}

// NMOS 6502 cycle counts. Reads: imm 2, zp 3, zpx/zpy 4, abs 4, absx/absy 4 (+1 on a page crossing), indx 6, indy 5 (+1). Stores never get the crossing penalty (absx/absy 5, indy 6).
// Read-modify-write: acc 2, zp 5, zpx 6, abs 6, absx 7 (the illegal ones also absy 7, indx/indy 8).
const STORES = new Set(['sta', 'stx', 'sty', 'sax']), RMW = new Set(['asl', 'lsr', 'rol', 'ror', 'inc', 'dec', 'dcp', 'isc', 'slo', 'sre', 'rla', 'rra']);
function cyc(mn, mode, crossed, taken) {
  switch (mode) {
    case 'imp': return mn === 'rts' || mn === 'rti' ? 6 : mn === 'pha' || mn === 'php' ? 3 : mn === 'pla' || mn === 'plp' ? 4 : mn === 'brk' ? 7 : 2;
    case 'acc': return 2;
    case 'rel': return 2 + taken + (taken ? crossed : 0);
    case 'imm': return 2;
  }
  if (mn === 'jsr') return 6;
  if (mn === 'jmp') return mode === 'ind' ? 5 : 3;
  const base = { zp: 3, zpx: 4, zpy: 4, abs: 4, absx: 4, absy: 4, indx: 6, indy: 5 }[mode];
  if (RMW.has(mn)) return { zp: 5, zpx: 6, abs: 6, absx: 7, absy: 7, indx: 8, indy: 8 }[mode];
  if (STORES.has(mn)) return mode === 'absx' || mode === 'absy' ? 5 : mode === 'indy' ? 6 : base;
  return base + ((mode === 'absx' || mode === 'absy' || mode === 'indy') ? crossed : 0);
}

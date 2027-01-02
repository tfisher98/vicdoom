// machine.mjs -- the C128 as far as this game uses it, in the 6502 emulator (tools/emu.mjs): no VICE. It boots the build's disk image the way x128 does (the packed program at $1c01
// started by its BASIC line, the data files loaded by the KERNAL's LOAD into the bank asked for), runs the raster interrupt chain, and gives the game's own input path (_readInput once a
// frame) to a scenario. What is modelled:
//   * RAM: two banks of 64K; the MMU's CR ($ff00: bit 0 = 0 I/O at $d000, bit 6 = the RAM bank above the common area) and RCR ($d506: the common RAM at the bottom, 1/4/8/16K); no ROMs: the KERNAL
//     entries the game calls ($ff68 SETBNK, $ffba SETLFS, $ffbd SETNAM, $ffd5 LOAD, $ffd2 BSOUT, $ffcc CLRCH, the IRQ return $ff33) are done by the host;
//   * the VIC's raster counter ($d012, $d011 bit 7), its raster compare and IRQ flags ($d019 / $d01a); the other VIC, SID and CIA registers read back what was written (CIA keys: nothing pressed);
//   * time: one cycle of the CPU is one cycle of the machine: 63 cycles a line, 312 lines a frame (PAL), the raster interrupt is taken when the line is reached and the I flag is clear.
// Not modelled: sprites, the bitmap and character output (the view is bank 1 RAM the game fills: tools/hrcheck.mjs and the like read it), the SID, the CIA timers, the serial bus, the keyboard matrix
// (a scenario pokes the game's key variables, as scenario.mjs does).
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join } from 'path';
import { CPU } from './emu.mjs';
await import('../vendor/lest/src/d64lib.js');

export const CYC_LINE = 63, LINES = 312;

// MODETRACE=<file>: per address, which MMU mode the CPU ran its instructions in (bit 0: the KERNAL ROM mapped over $c000-$ffff, bit 1: the game mode, no ROM), merged into the file at exit (tools/placeplan.mjs reads it:
// the code that never ran with the ROM mapped may be placed under it)
const STRICT_ROM = process.env.STRICTROM === '1';      // STRICTROM=1: a data read at $c000-$feff with the ROM mapped throws too (the ROM is what the CPU would read there)
const MODE_TRACE = process.env.MODETRACE ? new Uint8Array(65536) : null;
if (MODE_TRACE) process.on('exit', () => {
  const f = process.env.MODETRACE; if (existsSync(f)) { const old = readFileSync(f); for (let a = 0; a < 65536; a++) MODE_TRACE[a] |= old[a] ?? 0; }
  writeFileSync(f, MODE_TRACE);
});

export class Machine {
  constructor(d64, imgDir, { log = () => {} } = {}) {
    this.m0 = new Uint8Array(65536); this.m1 = new Uint8Array(65536);
    this.cr = 0; this.rcr = 0; this.pcr = Uint8Array.of(0x3f, 0x7f, 0x01, 0x41); this.vic = new Uint8Array(64); this.sid = new Uint8Array(32); this.col = new Uint8Array(1024); this.colB = new Uint8Array(1024); this.m0[1] = 0x73;  this.cia1 = new Uint8Array(16); this.cia2 = new Uint8Array(16);
    this.cia1[0] = this.cia1[1] = 0xff; this.cia2[0] = 0x03;
    this.t2latch = 0xffff; this.t2 = 0xffff; this.t2on = false; this.t2mask = 0; this.t2flags = 0; this.t2last = 0; this.nmiLine = false; this.nmis = 0;      // CIA 2 timer A (continuous): its underflow is an NMI when the mask has it
    this.taLatch = 0x4025; this.ta = this.taLatch; this.taOn = false; this.ciaMask = 0; this.ciaFlags = 0; this.lastC = 0;      // CIA 1 timer A: stopped (the C128's KERNAL takes its 60 Hz IRQ from the VIC's raster, below)
    this.vic[0x1a] = 1; this.vic[0x12] = 255;      // the KERNAL's raster IRQ, once a frame at line 255
    this.irqFlags = 0; this.line = 0; this.frames = 0; this.log = log; this.hooks = []; this.out = [];
    this.disk = new D64(new Uint8Array(readFileSync(d64)));
    this.imgDir = imgDir; this.syms = JSON.parse(readFileSync(join(imgDir, 'syms.json'), 'utf8'));
    this.vars = JSON.parse(readFileSync(join(imgDir, 'vars.json'), 'utf8'));
    this.kb = { dataBank: 0, nameBank: 0, sa: 0, name: '' };
    const cpu = this.cpu = new CPU(this.m0);
    cpu.rmwDummy = true;
    cpu.rd = a => this.rd(a & 0xffff);
    cpu.wr = (a, v) => this.wr(a & 0xffff, v & 255);
    this.m0[0x314] = 0x65; this.m0[0x315] = 0xfa;      // the KERNAL's IRQ vector: its default routine ($fa65), done below as the return
    const irqReturn = () => { const c = this.cpu; this.cr = c.pull(); c.y = c.pull(); c.x = c.pull(); c.a = c.pull(); c.p = c.pull(); const l = c.pull(), h = c.pull(); c.pc = h << 8 | l; };      // irqContinue: the KERNAL's pull and RTI
    this.traps = new Map([
      [0xff33, irqReturn], [0xfa65, () => { this.irqFlags = 0; irqReturn(); }],      // (the KERNAL's own IRQ routine acknowledges the raster interrupt)
      [0xffcc, () => this.rts()], [0xffd2, () => { this.out.push(this.cpu.a); this.rts(); }],
      [0xff68, () => { this.kb.dataBank = this.cpu.a & 15; this.kb.nameBank = this.cpu.x & 15; this.rts(); }],
      [0xffba, () => { this.kb.sa = this.cpu.y; this.rts(); }],
      [0xffbd, () => { const c = this.cpu, p = c.x | c.y << 8; let s = ''; for (let i = 0; i < c.a; i++) s += String.fromCharCode(this.ram(this.kb.nameBank, p + i)); this.kb.name = s; this.rts(); }],
      [0xffd5, () => this.load()],
      [0xfff0, () => { const c = this.cpu; if (c.c) { c.x = this.cur?.[0] ?? 0; c.y = this.cur?.[1] ?? 0; } else this.cur = [c.x, c.y]; this.rts(); }],      // PLOT
      [0xc322, () => { this.out.push(this.cpu.a); this.rts(); }],      // the screen editor's PRINT (text output: not kept)
      [0xffe4, () => { this.cpu.a = 0; this.cpu.nz(0); this.rts(); }],      // GETIN: no key
    ]);
  }
  // the memory the CPU sees: bank = the RAM bank of the address under the current CR / RCR
  common(a) { const n = [1024, 4096, 8192, 16384][this.rcr & 3]; return ((this.rcr & 4) && a < n) || ((this.rcr & 8) && a >= 0x10000 - n); }
  // bank 1 is what the CPU sees at a when CR selects it and the address is not in the common RAM. Until a program sets RCR's common bit (bit 2) the original builds get the old approximation: everything
  // below $4000 is bank 0's (they never ran with a small common area); the HALFRES build sets RCR itself (1K common) and gets the real thing
  b1(a) { return (this.cr & 0x40) && (this.rcr & 4 ? !this.common(a) : a >= 0x4000); }
  bankOf(a) { return this.b1(a) ? this.m1 : this.m0; }
  ram(bank, a) { return (bank & 1 ? this.m1 : this.m0)[a & 0xffff]; }
  io() { return !(this.cr & 1); }
  rd(a) {
    if (a < 0xd000 || a >= 0xe000) {
      if (a >= 0xff00 && a <= 0xff04) return a === 0xff00 ? this.cr : 0;
      if (STRICT_ROM && a >= 0xc000 && a < 0xff00 && (this.cr & 0x30) !== 0x30 && !this.b1(a)) throw new Error(`a read of $${a.toString(16)} with the KERNAL ROM mapped (CR=$${this.cr.toString(16)}, pc $${this.cpu.pc.toString(16)}): RAM under the ROM is not what the CPU sees in the KERNAL mode`);
      return this.b1(a) ? this.m1[a] : this.m0[a];
    }
    if (!this.io()) return this.bankOf(a)[a];
    if (a < 0xd400) {
      const r = a & 63;
      if (r === 0x12) return this.rasterLine() & 255;
      if (r === 0x11) return (this.vic[0x11] & 0x7f) | (this.rasterLine() > 255 ? 0x80 : 0);
      if (r === 0x19) return (this.irqFlags & 0x0f) | ((this.irqFlags & this.vic[0x1a] & 0x0f) ? 0x80 : 0) | 0x70;
      if (r === 0x1a) return this.vic[0x1a] | 0xf0;
      return r < 0x2f ? this.vic[r] : 0xff;
    }
    if (a < 0xd500) return this.sid[a & 31];
    if (a < 0xd600) { if ((a & 15) === 0) return this.cr; if ((a & 15) >= 1 && (a & 15) <= 4) return this.pcr[(a & 15) - 1]; if ((a & 15) === 6) return this.rcr | 0xf0; return 0; }
    if (a < 0xdc00) return ((this.m0[1] & 1) ? this.col : this.colB)[a & 1023] | 0xf0;
    if (a < 0xdd00) { const r = a & 15; if (r === 4) return this.ta & 255; if (r === 5) return this.ta >> 8 & 255; if (r === 13) { const v = this.ciaFlags | (this.ciaFlags & this.ciaMask ? 0x80 : 0); this.ciaFlags = 0; return v; } return this.cia1[r]; }
    if (a < 0xde00) { const r = a & 15; if (r === 4) return this.t2 & 255; if (r === 5) return this.t2 >> 8 & 255; if (r === 13) { const v = this.t2flags | (this.t2flags & this.t2mask ? 0x80 : 0); this.t2flags = 0; return v; } return this.cia2[r]; }
    return 0xff;
  }
  wr(a, v) {
    if (a < 0xd000 || a >= 0xe000) {
      if (a >= 0xff00 && a <= 0xff04) { if (a === 0xff00) this.cr = v; else this.cr = this.pcr[a - 0xff01]; return; }      // $ff01-$ff04: the load configuration registers: CR = the preconfiguration register ($d501-$d504), whatever is written
      if (this.b1(a)) this.m1[a] = v; else this.m0[a] = v;
      return;
    }
    if (!this.io()) { this.bankOf(a)[a] = v; return; }
    if (a < 0xd400) {
      const r = a & 63;
      if (r === 0x19) { this.irqFlags &= ~v & 0x0f; return; }
      if (r < 0x2f) this.vic[r] = v;
      return;
    }
    if (a < 0xd500) { this.sid[a & 31] = v; return; }
    if (a < 0xd600) { if ((a & 15) === 0) this.cr = v; else if ((a & 15) >= 1 && (a & 15) <= 4) this.pcr[(a & 15) - 1] = v; else if ((a & 15) === 6) this.rcr = v & 15; return; }
    if (a < 0xdc00) { ((this.m0[1] & 1) ? this.col : this.colB)[a & 1023] = v & 15; return; }
    if (a < 0xdd00) {
      const r = a & 15;
      if (r === 4) this.taLatch = this.taLatch & 0xff00 | v; else if (r === 5) this.taLatch = this.taLatch & 255 | v << 8;
      else if (r === 13) { if (v & 0x80) this.ciaMask |= v & 31; else this.ciaMask &= ~v; }
      else if (r === 14) { this.taOn = !!(v & 1); if (v & 16) this.ta = this.taLatch; }
      this.cia1[r] = v; return;
    }
    if (a < 0xde00) {
      const r = a & 15;
      if (r === 4) this.t2latch = this.t2latch & 0xff00 | v; else if (r === 5) { this.t2latch = this.t2latch & 255 | v << 8; if (!this.t2on) this.t2 = this.t2latch; }
      else if (r === 13) { if (v & 0x80) this.t2mask |= v & 31; else this.t2mask &= ~v; }
      else if (r === 14) { this.t2on = !!(v & 1); if (v & 16) this.t2 = this.t2latch; this.t2last = this.cpu.cycles; }
      this.cia2[r] = v; return;
    }
  }
  rasterLine() { return Math.floor(this.cpu.cycles / CYC_LINE) % LINES; }
  rts() { const c = this.cpu, l = c.pull(), h = c.pull(); c.pc = ((h << 8 | l) + 1) & 0xffff; }
  // the KERNAL's LOAD: the file named by SETNAM, from the disk, into the bank SETBNK named; SETLFS's secondary address 0 = at X/Y, else at the file's own address
  load() {
    const c = this.cpu, name = this.kb.name, d = this.disk.readFile(name) ?? this.disk.readFile(name.toLowerCase());
    if (!d) { this.log(`LOAD: no file "${name}"`); c.c = 1; c.a = 4; this.rts(); return; }
    const addr = this.kb.sa === 0 ? c.x | c.y << 8 : d[0] | d[1] << 8, n = d.length - 2, bank = this.kb.dataBank & 1;
    for (let i = 0; i < n; i++) { const t = (addr + i) & 0xffff; (bank && (this.rcr & 4 ? !this.common(t) : t >= 0x4000) ? this.m1 : this.m0)[t] = d[2 + i]; }      // (the KERNAL's STASH names the bank itself: only the common RAM is bank 0's)
    const end = (addr + n) & 0xffff; c.x = end & 255; c.y = end >> 8; c.c = 0; this.loaded = (this.loaded ?? []).concat([[name, addr, n, bank]]);
    this.rts();
  }
  // the program is started the way BASIC does: LOAD "*" puts it at $1c01, RUN takes the SYS address of its first line
  // (the program is taken unpacked from the linker's output: the exomizer stub ends by jumping into BASIC, which is not here; the packer is the build's affair)
  boot() {
    const d = readFileSync(join(this.imgDir, 'doom_u128.prg'));
    const a = d[0] | d[1] << 8; this.m0.set(d.subarray(2), a);
    let p = a + 4; while (this.m0[p] !== 0x9e && p < a + 24) p++;       // the SYS token, then the address in digits
    if (this.m0[p] !== 0x9e) throw new Error('no SYS in the first BASIC line');
    let sys = 0; for (p++; this.m0[p] === 0x20; p++); for (; this.m0[p] >= 0x30 && this.m0[p] <= 0x39; p++) sys = sys * 10 + this.m0[p] - 0x30;
    this.m0[0xa03] = 0xff;      // the KERNAL's PAL flag (the machine is PAL: 63 cycles a line, 312 lines)
    this.cr = 0; this.rcr = 0; const c = this.cpu; c.pc = sys; c.sp = 0xf8; c.i = 0;
  }
  // the raster interrupt: the compare line is reached with the interrupt enabled: the CPU takes it when I is clear (the KERNAL's entry, when its ROM is in: the hardware pushes, the ROM pushes A X Y and CR, sets CR = 0 and jumps by $0314; its exit $ff33 pops them)
  checkIrq() {
    const c = this.cpu, line = this.rasterLine();
    if (line !== this.line) {
      this.line = line; if (line === 0) this.frames++;
      if ((this.vic[0x1a] & 1) && line === (this.vic[0x12] | (this.vic[0x11] & 0x80) << 1)) this.irqFlags |= 1;
    }
    if (this.taOn) {
      this.ta -= c.cycles - this.lastC;
      while (this.ta < 0) { this.ciaFlags |= 1; this.ta += this.taLatch + 1; }
    }
    this.lastC = c.cycles;
    if (this.t2on) {
      this.t2 -= c.cycles - this.t2last;
      while (this.t2 < 0) { this.t2flags |= 1; this.t2 += this.t2latch + 1; }
    }
    this.t2last = c.cycles;
    const nl = !!(this.t2flags & this.t2mask);
    if (nl && !this.nmiLine) { this.nmis++; c.push(c.pc >> 8); c.push(c.pc & 255); c.push(c.p & ~0x10); c.i = 1; c.cycles += 7; c.pc = this.rd(0xfffa) | this.rd(0xfffb) << 8; }
    this.nmiLine = nl;
    if (!c.i && ((this.irqFlags & this.vic[0x1a] & 0x0f) || (this.ciaFlags & this.ciaMask))) {
      c.push(c.pc >> 8); c.push(c.pc & 255); c.push(c.p & ~0x10); c.i = 1; c.cycles += 7;
      if (((this.cr >> 4) & 3) === 0) { this.ciaFlags = 0; c.push(c.a); c.push(c.x); c.push(c.y); c.push(this.cr); this.cr = 0; c.pc = this.m0[0x314] | this.m0[0x315] << 8; }
      else c.pc = this.rd(0xfffe) | this.rd(0xffff) << 8;
    }
  }
  step() {
    const c = this.cpu, pc = c.pc;
    if (MODE_TRACE) MODE_TRACE[pc] |= (this.cr & 0x30) !== 0x30 ? 1 : 2;
    const h = this.hooks[pc]; if (h && h(this) === 'stop') return 'stop';
    if (pc >= 0xc000 && (this.cr & 0x30) !== 0x30) {      // the KERNAL / editor ROM is in at $c000-$ffff (CR bits 5-4 not 11): there is no RAM to run there; the entries the game calls are done by the host
      const t = this.traps.get(pc); if (t) { t(); c.cycles += 12; this.checkIrq(); return; }
      if (pc >= 0xff80) { this.log(`KERNAL ${pc.toString(16)} (ignored)`); this.rts(); return; }
      if (pc < 0xff00) throw new Error(`the CPU runs at $${pc.toString(16)} with the KERNAL ROM mapped (CR=$${this.cr.toString(16)}): code placed under the ROM is called outside the game mode`);
    }
    c.step(); this.checkIrq();
  }
  // run until a hook says 'stop' or the budget of cycles is used
  run(maxCycles = 5e8) { const end = this.cpu.cycles + maxCycles; while (this.cpu.cycles < end) if (this.step() === 'stop') return true; return false; }
  addr(n) { const a = this.syms[n]; if (a === undefined) throw new Error(`no symbol ${n}`); return a; }
  poke(n, v) { const a = this.addr(n); this.m0.set([].concat(v), a); }
}

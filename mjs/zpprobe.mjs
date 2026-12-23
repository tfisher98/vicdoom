// zpprobe.mjs -- which zero-page bytes does the KERNAL READ or WRITE once the game's code is running?
//
// TWO views are combined, because neither is complete:
//  * STORES: `trace store` on the bytes nobody in the game owns (tools/zpowners.mjs) and that the disk under test has not promoted a variable into (the game would hit the tracepoint
//    millions of times). This sees what VICE's own TRAPS write -- loading a file does not run the KERNAL's IEC code, VICE intercepts it and sets $a4, $ae ... directly -- which no
//    instruction trace can see. The bytes the disk did promote into are covered by a probe disk built with a different pool (ZP_POOL), see the last argument.
//  * EXECUTION: VICE does not report zero-page LOADS to a tracepoint, so the probe also traces the KERNAL's instructions, and only those:
// `trace exec` on the ROM ($c000-$ffff: the KERNAL and the screen editor) and on the KERNAL's RAM routines ($0200-$03ff). Every instruction line carries its operand and the
// registers, so the zero-page bytes it touches are decoded here: `lda $e0`, `sta $a4`, `inc $c6` (read and written), `lda ($c3),y` (the pointer bytes $c3, $c4 are read),
// `lda ($c3,x)` (the pointer at $c3+X), `lda $d0,x`. Reads and writes are told apart by the mnemonic.
//
// Tracing starts at the game's own entry: the SYS target $1c0d is first the packer's decruncher stub, then, once decrunched, the game's `jsr $ffcc`; arming waits for the latter.
// Everything before is the boot. Only code the scenario actually ran is seen, so the scenario ('rom' in tests/scenarios.mjs) walks every path that calls into the ROM: title menu,
// options, the text screens, new game, level loads, the pause menu, the automap, the end-of-level and victory screens, death. Breakpoints on the game routines that make the calls
// say which were reached (the key waits of the text screens go through the KERNAL's key count: the probe answers them at `_scan_keyboard`).
//   node mjs/zpprobe.mjs [scenario] [out.json] [d64] [imgDir] [promoted bytes of that disk, e.g. 1e-2f,3e-3f]       MERGE=1 adds this run's findings to out.json
import { writeFileSync, readFileSync, existsSync } from 'fs';
import { runScenario } from './tools/scenario.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
import { owners } from './tools/zpowners.mjs';
const [, , scName = 'rom', out = 'mjs/layout/zpprobe.json', d64 = 'mjs/build/doom128.d64', img = 'mjs/build/img', skipArg = ''] = process.argv;
const skip = new Set(skipArg.split(',').filter(Boolean).flatMap(r => { const [a, b = a] = r.split('-').map(x => parseInt(x, 16)); return Array.from({ length: b - a + 1 }, (_, i) => a + i); }));
const own = owners();
const storeRanges = []; for (let a = 2; a < 256; a++) if (!own[a] && !skip.has(a)) { const r = storeRanges.at(-1); if (r && r[1] === a - 1) r[1] = a; else storeRanges.push([a, a]); }
const sc = SCENARIOS[scName];
const syms = JSON.parse(readFileSync(`${img}/syms.json`, 'utf8'));
const ENTRY = 0x1c0d;
const COVER = ['_runMenu', '_load_full_text_screen', '_load_data_file', '_load_bank', '_automap', '_meltScreen', '_summaryScreen', '_victoryScreen', '_playMusic', '_drawMenu', '_printCentered']
  .filter(n => syms[n] !== undefined).map(n => [n, syms[n]]);
const covered = new Map();           // routine -> times reached
const hits = new Map();              // addr -> { r, w, pcs: Map(pc -> n), phases: Set }
let armed = false, scans = 0, instrs = 0; const T0 = Date.now();
const phaseOf = () => sc.phase ?? 'start-up';
const WRITE = new Set(['STA', 'STX', 'STY', 'STZ', 'SAX', 'SHA', 'SHX', 'SHY']);
const RMW = new Set(['INC', 'DEC', 'ASL', 'LSR', 'ROL', 'ROR', 'DCP', 'ISC', 'SLO', 'SRE', 'RLA', 'RRA']);
const LINE = /^\.C:([0-9a-f]{4})\s+(?:[0-9A-F]{2}\s)+\s*([A-Z]{3})\s+(\S*)\s+-\s+A:([0-9A-F]{2}) X:([0-9A-F]{2}) Y:([0-9A-F]{2})/;
const note = (a, kind, pc, h) => {
  if (a < 2 || a > 255) return;
  const e = hits.get(a) ?? hits.set(a, { r: 0, w: 0, pcs: new Map(), phases: new Set() }).get(a);
  if (kind === 'r' || kind === 'rw') e.r++; if (kind === 'w' || kind === 'rw') e.w++;
  e.pcs.set(pc, (e.pcs.get(pc) ?? 0) + 1); e.phases.add(phaseOf(h));
};
const isKernal = pc => pc >= 0xc000 || (pc >= 0x0200 && pc < 0x0400);
const outside = new Map();
const parse = (text, h) => {
  const L = text.split('\n');
  for (let i = 0; i < L.length; i++) {
    const l = L[i];
    const sm = /^#\d+ \(Trace store ([0-9a-f]{4})\)/.exec(l);
    if (sm) {                                             // a store (possibly VICE's own trap writing): the line after says where the CPU was
      const pm = /^\.C:([0-9a-f]{4})/.exec(L[i + 1] ?? ''); const pc = pm ? parseInt(pm[1], 16) : 0;
      if (isKernal(pc)) note(parseInt(sm[1], 16), 'w', pc, h); else { const k = `$${pc.toString(16)} store $${sm[1]}`; outside.set(k, (outside.get(k) ?? 0) + 1); }
      continue;
    }
    const m = LINE.exec(l); if (!m) continue;
    const pc = parseInt(m[1], 16); if (!(pc >= 0xc000 || (pc >= 0x0200 && pc < 0x0400))) continue;      // the KERNAL only
    instrs++;
    const [, , mn, op, a, x, y] = m; const X = parseInt(x, 16), Y = parseInt(y, 16);
    let mm;
    const kind = WRITE.has(mn) ? 'w' : RMW.has(mn) ? 'rw' : 'r';
    if ((mm = /^\(\$([0-9A-F]{2})\),Y$/.exec(op))) { const z = parseInt(mm[1], 16); note(z, 'r', pc, h); note((z + 1) & 255, 'r', pc, h); }          // pointer bytes
    else if ((mm = /^\(\$([0-9A-F]{2}),X\)$/.exec(op))) { const z = (parseInt(mm[1], 16) + X) & 255; note(z, 'r', pc, h); note((z + 1) & 255, 'r', pc, h); }
    else if ((mm = /^\$([0-9A-F]{2}),X$/.exec(op))) note((parseInt(mm[1], 16) + X) & 255, kind, pc, h);
    else if ((mm = /^\$([0-9A-F]{2}),Y$/.exec(op))) note((parseInt(mm[1], 16) + Y) & 255, kind, pc, h);
    else if ((mm = /^\$([0-9A-F]{2})$/.exec(op))) note(parseInt(mm[1], 16), kind, pc, h);
  }
};
const early = async (o, mon) => {
  const pc = mon.pcOf(o);
  if (pc === ENTRY && !armed) {
    const b = await mon.mem(ENTRY, 3);
    if (b[0] === 0x20 && b[1] === 0xcc && b[2] === 0xff) {                // jsr $ffcc: the decrunched game, not the packer's stub
      armed = true;
      for (const r of ['c000 ffff', '0200 03ff']) await mon.cmd(`trace exec ${r}`);
      for (const [a, b] of storeRanges) await mon.cmd(`trace store ${a.toString(16).padStart(4, '0')} ${b.toString(16).padStart(4, '0')}`);
    }
  } else if (pc === syms._scan_keyboard) {
    // the text screens, the end-of-level screen and the like wait for a key through the KERNAL's key count ($d0), not through _readInput: say one was pressed
    scans++; await mon.cmd('> d0 01');
  } else for (const [n, a] of COVER) if (pc === a) covered.set(n, (covered.get(n) ?? 0) + 1);
};
const res = await runScenario(d64, img, sc, {
  log: () => {},
  setup: async mon => { await mon.cmd(`break ${ENTRY.toString(16)}`); await mon.cmd(`break ${syms._scan_keyboard.toString(16)}`); for (const [, a] of COVER) await mon.cmd(`break ${a.toString(16)}`); },
  onEarly: early,
  onReply: (h, text) => { parse(text, h); if (h && h % 20 === 0) console.log(`  hit ${h} (${phaseOf(h)}), ${instrs} KERNAL instructions so far, ${Math.round((Date.now() - T0) / 1000)}s`); },
});
if (!armed) { console.error('the game entry was never reached: nothing traced'); process.exit(1); }
let rows = [...hits].sort((a, b) => a[0] - b[0]).map(([a, e]) => ({ addr: a, reads: e.r, writes: e.w, pcs: [...e.pcs].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([pc]) => pc.toString(16)), phases: [...e.phases] }));
if (process.env.MERGE === '1' && existsSync(out)) {
  const old = new Map(JSON.parse(readFileSync(out, 'utf8')).map(r => [r.addr, r]));
  for (const r of rows) { const o = old.get(r.addr); if (o) { o.reads += r.reads; o.writes += r.writes; o.pcs = [...new Set([...o.pcs, ...r.pcs])].slice(0, 4); o.phases = [...new Set([...o.phases, ...r.phases])]; } else old.set(r.addr, r); }
  rows = [...old.values()].sort((a, b) => a.addr - b.addr);
}
writeFileSync(out, JSON.stringify(rows));
for (const [h, snap] of Object.entries(res.checkpoints)) console.log(`  state at hit ${h}: ` + ['_level', '_clev', '_endLevel', '_health', '_menu', '_stackDepth', '_frame'].map(n => `${n.slice(1)}=${snap[n]?.[0]}`).join(' '));
console.log(`KERNAL instructions decoded: ${instrs}; stores traced on ${storeRanges.map(([a, b]) => '$' + a.toString(16) + (b > a ? '-$' + b.toString(16) : '')).join(' ')}`);
if (outside.size) console.log(`stores to those bytes by code that is not the KERNAL: ${[...outside].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, c]) => k + ' x' + c).join('; ')}`);
console.log(`routines reached: ${COVER.map(([n]) => `${n.replace(/^_/, '')} x${covered.get(n) ?? 0}`).join(', ')}, scan_keyboard x${scans}`);
console.log(`${rows.length} zero-page bytes used by the KERNAL after the game started${process.env.MERGE === '1' ? ' (merged with the earlier file)' : ''}:`);
for (const r of rows) console.log(`  $${r.addr.toString(16).padStart(2, '0')}  read ${String(r.reads).padStart(6)}  written ${String(r.writes).padStart(6)}  from ${r.pcs.map(p => '$' + p).join(' ')}  [${r.phases.join(', ')}]`);

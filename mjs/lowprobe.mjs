// lowprobe.mjs -- which bytes of $0200-$03ff does the KERNAL READ, WRITE or EXECUTE once the game's code is running?  (zpprobe.mjs's twin for the rest of the common 1K.)
//   * STORES: `trace store 0200 03ff` (the game's own vectors $0314-$031b excluded: it writes them itself) sees VICE's traps too (a LOAD does not run the KERNAL's IEC code).
//   * EXECUTION: `trace exec` on the ROM ($c000-$ffff) and on the KERNAL's RAM routines ($0200-$03ff); every instruction's operand is decoded: `lda $0300`, `sta $0354,x`, `jmp ($0314)` (two
//     bytes), and a instruction whose own bytes lie in $0200-$03ff marks those bytes executed.
// Same arming and scenario as zpprobe.mjs (the 'rom' scenario walks every path that calls into the ROM).
//   node mjs/lowprobe.mjs [scenario] [out.json] [d64] [imgDir]
import { writeFileSync, readFileSync } from 'fs';
import { runScenario } from './tools/scenario.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
const [, , scName = 'rom', out = 'mjs/layout/lowprobe.json', d64 = 'mjs/build/doom128.d64', img = 'mjs/build/img'] = process.argv;
const sc = SCENARIOS[scName];
const syms = JSON.parse(readFileSync(`${img}/syms.json`, 'utf8'));
const ENTRY = 0x1c0d, LO = 0x200, HI = 0x3ff;
const COVER = ['_runMenu', '_load_full_text_screen', '_load_data_file', '_load_bank', '_automap', '_meltScreen', '_summaryScreen', '_victoryScreen', '_playMusic', '_drawMenu', '_printCentered']
  .filter(n => syms[n] !== undefined).map(n => [n, syms[n]]);
const covered = new Map(), hits = new Map();
let armed = false, scans = 0, instrs = 0; const T0 = Date.now();
const phaseOf = () => sc.phase ?? 'start-up';
const WRITE = new Set(['STA', 'STX', 'STY', 'STZ', 'SAX', 'SHA', 'SHX', 'SHY']);
const RMW = new Set(['INC', 'DEC', 'ASL', 'LSR', 'ROL', 'ROR', 'DCP', 'ISC', 'SLO', 'SRE', 'RLA', 'RRA']);
const FLOW = new Set(['JSR', 'JMP', 'BCC', 'BCS', 'BEQ', 'BNE', 'BMI', 'BPL', 'BVC', 'BVS', 'BRA']);
const LINE = /^\.C:([0-9a-f]{4})\s+((?:[0-9A-F]{2}\s)+)\s*([A-Z]{3})\s+(\S*)\s+-\s+A:([0-9A-F]{2}) X:([0-9A-F]{2}) Y:([0-9A-F]{2})/;
const note = (a, kind, pc, h) => {
  if (a < LO || a > HI) return;
  const e = hits.get(a) ?? hits.set(a, { r: 0, w: 0, x: 0, pcs: new Map(), phases: new Set() }).get(a);
  if (kind === 'r' || kind === 'rw') e.r++; if (kind === 'w' || kind === 'rw') e.w++; if (kind === 'x') e.x++;
  e.pcs.set(pc, (e.pcs.get(pc) ?? 0) + 1); e.phases.add(phaseOf(h));
};
const isKernal = pc => pc >= 0xc000 || (pc >= LO && pc <= HI);
const outside = new Map();
const parse = (text, h) => {
  const L = text.split('\n');
  for (let i = 0; i < L.length; i++) {
    const l = L[i];
    const sm = /^#\d+ \(Trace store ([0-9a-f]{4})\)/.exec(l);
    if (sm) {
      const pm = /^\.C:([0-9a-f]{4})/.exec(L[i + 1] ?? ''); const pc = pm ? parseInt(pm[1], 16) : 0;
      if (isKernal(pc)) note(parseInt(sm[1], 16), 'w', pc, h); else { const k = `$${pc.toString(16)} store $${sm[1]}`; outside.set(k, (outside.get(k) ?? 0) + 1); }
      continue;
    }
    const m = LINE.exec(l); if (!m) continue;
    const pc = parseInt(m[1], 16); if (!isKernal(pc)) continue;
    instrs++;
    const bytes = m[2].trim().split(/\s+/), [, , , mn, op, , x, y] = m, X = parseInt(x, 16), Y = parseInt(y, 16);
    if (pc >= LO && pc <= HI) for (let k = 0; k < bytes.length; k++) note(pc + k, 'x', pc, h);
    let mm;
    const kind = WRITE.has(mn) ? 'w' : RMW.has(mn) ? 'rw' : 'r';
    if ((mm = /^\(\$([0-9A-F]{4})\)$/.exec(op))) { const a = parseInt(mm[1], 16); note(a, 'r', pc, h); note(a + 1, 'r', pc, h); }                // jmp (abs)
    else if (FLOW.has(mn)) continue;
    else if ((mm = /^\$([0-9A-F]{4}),X$/.exec(op))) note((parseInt(mm[1], 16) + X) & 0xffff, kind, pc, h);
    else if ((mm = /^\$([0-9A-F]{4}),Y$/.exec(op))) note((parseInt(mm[1], 16) + Y) & 0xffff, kind, pc, h);
    else if ((mm = /^\$([0-9A-F]{4})$/.exec(op))) note(parseInt(mm[1], 16), kind, pc, h);
  }
};
const early = async (o, mon) => {
  const pc = mon.pcOf(o);
  if (pc === ENTRY && !armed) {
    const b = await mon.mem(ENTRY, 3);
    if (b[0] === 0x20 && b[1] === 0xcc && b[2] === 0xff) {
      armed = true;
      for (const r of ['c000 ffff', '0200 03ff']) await mon.cmd(`trace exec ${r}`);
      for (const r of ['0200 0313', '031c 03ff']) await mon.cmd(`trace store ${r}`);
    }
  } else if (pc === syms._scan_keyboard) { scans++; await mon.cmd('> d0 01'); }
  else for (const [n, a] of COVER) if (pc === a) covered.set(n, (covered.get(n) ?? 0) + 1);
};
const res = await runScenario(d64, img, sc, {
  log: () => {},
  setup: async mon => { await mon.cmd(`break ${ENTRY.toString(16)}`); await mon.cmd(`break ${syms._scan_keyboard.toString(16)}`); for (const [, a] of COVER) await mon.cmd(`break ${a.toString(16)}`); },
  onEarly: early,
  onReply: (h, text) => { parse(text, h); if (h && h % 20 === 0) console.log(`  hit ${h} (${phaseOf(h)}), ${instrs} KERNAL instructions so far, ${Math.round((Date.now() - T0) / 1000)}s`); },
});
if (!armed) { console.error('the game entry was never reached: nothing traced'); process.exit(1); }
const rows = [...hits].sort((a, b) => a[0] - b[0]).map(([a, e]) => ({ addr: a, reads: e.r, writes: e.w, exec: e.x, pcs: [...e.pcs].sort((p, q) => q[1] - p[1]).slice(0, 3).map(([pc]) => pc.toString(16)), phases: [...e.phases] }));
writeFileSync(out, JSON.stringify(rows));
console.log(`KERNAL instructions decoded: ${instrs}`);
if (outside.size) console.log(`stores to $0200-$03ff by code that is not the KERNAL: ${[...outside].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, c]) => k + ' x' + c).join('; ')}`);
console.log(`routines reached: ${COVER.map(([n]) => `${n.replace(/^_/, '')} x${covered.get(n) ?? 0}`).join(', ')}, scan_keyboard x${scans}`);
// the used bytes as ranges
const used = [...hits.keys()].sort((a, b) => a - b), rng = [];
for (const a of used) { const r = rng.at(-1); if (r && r[1] === a - 1) r[1] = a; else rng.push([a, a]); }
console.log(`${used.length} bytes of $0200-$03ff touched by the KERNAL: ${rng.map(([a, b]) => '$' + a.toString(16) + (b > a ? '-$' + b.toString(16) : '')).join(' ')}`);
const free = []; for (let a = LO; a <= HI; a++) if (!hits.has(a)) { const r = free.at(-1); if (r && r[1] === a - 1) r[1] = a; else free.push([a, a]); }
console.log(`never touched (${512 - used.length} bytes): ${free.map(([a, b]) => '$' + a.toString(16) + (b > a ? '-$' + b.toString(16) : '')).join(' ')}`);
for (const r of rows) console.log(`  $${r.addr.toString(16)}  read ${String(r.reads).padStart(6)}  written ${String(r.writes).padStart(6)}  executed ${String(r.exec).padStart(6)}  from ${r.pcs.map(p => '$' + p).join(' ')}`);

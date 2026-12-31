// scenario.mjs -- run a scripted scenario on a build in x128 and read the game's STATE at checkpoints, by variable NAME.
//
// Why by name: the layout of the program will change (buffers are rehomed, variables move into zero page), so no address may be baked into a test. A build is
// described by its two tables, written by link.mjs: syms.json (name -> address) and vars.json (every variable of the data segments: name, address, size).
// The scenario drives the game through its own input path: the machine is stopped at the k-th call of _readInput (once per game frame) and the keys the game would
// have scanned are poked into its key variables, so what happens depends on the frame count, not on wall-clock time.
//
//   scenario = { name, hits, events: [{ at, poke: { name: value | [bytes] } }], holds: [{ from, to, poke }], checkpoints: [hit, ...] }
//   runScenario(d64, imgDir, scenario, { log }) -> { checkpoints: { [hit]: { [varName]: [bytes] } } }
import { readFileSync } from 'fs';
import { join, resolve } from 'path';
import { freePort, launch, textMonitor, LAUNCH_FLAGS } from './vice.mjs';

const hex = n => n.toString(16);

// opts: log(msg); setup(mon) after the _readInput breakpoint is set (e.g. a tracepoint); onReply(hit, text) with everything the monitor printed up to that hit
export async function runScenario(d64, imgDir, sc, { log = () => {}, setup, onReply, onEarly, onHit } = {}) {
  if (process.env.HEADLESS === '1') return (await import('./scenfast.mjs')).runScenarioFast(d64, imgDir, sc, { log, setup, onReply, onEarly, onHit });      // HEADLESS=1: no x128, the emulator's machine (tools/machine.mjs)
  const syms = JSON.parse(readFileSync(join(imgDir, 'syms.json'), 'utf8'));
  const vars = JSON.parse(readFileSync(join(imgDir, 'vars.json'), 'utf8'));
  const addr = n => { if (syms[n] === undefined) throw new Error(`scenario ${sc.name}: no symbol ${n}`); return syms[n]; };
  // two reads cover all the state: zero page, and the span of DATA/BSS
  const zp = vars.filter(v => v.seg === 'ZP'), mm = vars.filter(v => v.seg !== 'ZP');
  const ranges = [[Math.min(...zp.map(v => v.addr)), Math.max(...zp.map(v => v.addr + v.size))], [Math.min(...mm.map(v => v.addr)), Math.max(...mm.map(v => v.addr + v.size))]];
  const port = await freePort();
  const v = await launch([...LAUNCH_FLAGS, '-40col', '-warp', ...(process.env.VICE_EXTRA ? process.env.VICE_EXTRA.split(' ') : []), '-remotemonitor', '-remotemonitoraddress', `ip4://127.0.0.1:${port}`, '-autostart', resolve(d64)],
    { hardCapMs: 900000, label: `scenario ${sc.name}` });
  let mon;
  try {
    mon = await textMonitor(port, { replyMs: +(process.env.SCREPLY ?? 300000) });
    const RI = addr('_readInput');
    await mon.cmd(`break ${hex(RI)}`);
    if (setup) await setup(mon, addr);
    const poke = async obj => { for (const [n, val] of Object.entries(obj)) await mon.cmd(`> ${hex(addr(n))} ${[].concat(val).map(b => b.toString(16)).join(' ')}`); };
    const out = {}; let driver = null;
    for (let h = 1; h <= sc.hits; h++) {
      let o = await mon.cmd('x');
      for (let k = 0; k < (sc.maxEarly ?? 40) && mon.pcOf(o) !== RI; k++) { onReply?.(0, o); await onEarly?.(o, mon); o = await mon.cmd("x"); }   // autostart can enter the monitor early on (or the boot loads files before the first frame): resume
      if (mon.pcOf(o) !== RI) throw new Error(`scenario ${sc.name}, hit ${h}: stopped at $${hex(mon.pcOf(o))}, not _readInput`);
      onReply?.(h, o);
      for (const e of sc.events) if (e.at === h) await poke(e.poke);
      if (onHit) await onHit(h, mon, port);          // e.g. a screenshot at frame h
      for (const hd of sc.holds ?? []) if (h >= hd.from && h < hd.to) await poke(hd.poke);
      if (sc.driver) {                                      // closed loop: a generator that sees the game's state each frame (sc.stateVars, one byte each) and yields the pokes
        if (!driver) { driver = sc.driver(); driver.next(); }
        const st = {}; for (const n of sc.stateVars) st[n] = (await mon.mem(addr(n), 1))[0];
        if (process.env.SCLOG) {                            // debugging: which routine called _readInput (the return address on the stack)
          const sp = parseInt(/SP:([0-9a-f]{2})/.exec(o)?.[1] ?? '0', 16), b = await mon.mem(0x100 + sp + 1, 2), ra = (b[0] | b[1] << 8) + 1;
          const near = Object.entries(syms).filter(([n, a]) => a <= ra && !/_L[0-9A-F]{4}/.test(n) && a > 0x1c00).sort((x, y) => y[1] - x[1])[0];
          console.log('hit', h, JSON.stringify(st), 'called from', near ? `${near[0]}+${ra - near[1]}` : '$' + ra.toString(16));
        }
        const r = driver.next(st); if (r.done) break; if (r.value) await poke(r.value);
      }
      if (sc.checkpoints.includes(h)) {
        const mems = []; for (const [a, b] of ranges) mems.push([a, await mon.mem(a, b - a)]);
        const snap = {};
        { const rm = /A:([0-9a-f]{2}) X:([0-9a-f]{2}) Y:([0-9a-f]{2}) SP:([0-9a-f]{2})/.exec(o); if (rm) snap.__regs = rm.slice(1).map(h => parseInt(h, 16)); }   // A, X, Y, SP at the breakpoint (the monitor prints them)
        for (const x of vars) { const [base, bytes] = mems.find(([a, m]) => x.addr >= a && x.addr + x.size <= a + m.length) ?? []; if (bytes) snap[x.name] = bytes.slice(x.addr - base, x.addr - base + x.size); }
        for (const [a, n, cr] of sc.extraMem ?? []) {     // raw memory ranges (e.g. the view buffer), keyed mem_<addr>; with a third number, the range as the CPU sees it with that CR value (bank 1: $7e), keyed mem_<addr>_<cr>
          if (cr === undefined) { snap[`mem_${a.toString(16)}`] = await mon.mem(a, n); continue; }
          const cur = /ff00\s+([0-9a-f]{2})/i.exec(await mon.cmd('m ff00 ff00'))[1];
          await mon.cmd('> ff00 ' + cr.toString(16));
          snap[`mem_${a.toString(16)}_${cr.toString(16)}`] = await mon.mem(a, n);
          await mon.cmd('> ff00 ' + cur);
        }
        out[h] = snap; log(`  checkpoint ${h}: ${Object.keys(snap).length} variables`);
      }
    }
    return { checkpoints: out };
  } catch (e) {
    if (process.env.SCDIAG) {       // debugging a stall: a second monitor connection stops the machine where it is
      try { mon?.close(); await new Promise(r => setTimeout(r, 500)); const m2 = await textMonitor(port, { replyMs: 20000 }); for (const c of (process.env.SCDIAG === '1' ? 'r;m 0314 0315;m d011 d012;m ff00 ff00' : process.env.SCDIAG).split(';')) console.log(`DIAG ${c}:`, (await m2.cmd(c)).trim()); } catch (e2) { console.log('diag failed:', e2.message); }
    }
    throw e;
  } finally { v.kill(); }
}

// compare two results (same variable names): -> { compared, differ: [{ at, name, a, b }] }; `skip` = Set of volatile names
export function compare(a, b, skip = new Set()) {
  let compared = 0; const differ = [];
  for (const at of Object.keys(a.checkpoints)) {
    const x = a.checkpoints[at], y = b.checkpoints[at] ?? {};
    for (const name of Object.keys(x)) {
      if (skip.has(name)) continue;
      if (!(name in y)) { differ.push({ at, name, a: x[name], b: null }); continue; }
      compared++;
      if (x[name].length !== y[name].length || x[name].some((byte, i) => byte !== y[name][i])) differ.push({ at, name, a: x[name], b: y[name] });
    }
  }
  return { compared, differ };
}

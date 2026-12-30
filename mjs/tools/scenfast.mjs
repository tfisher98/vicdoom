// scenfast.mjs -- tools/scenario.mjs without x128: the same scenario (events, holds, driver, checkpoints), run on the headless machine (tools/machine.mjs). The machine is stopped at the k-th call of
// _readInput (once per game frame, as the VICE runner does), the keys are poked into the game's key variables, and at a checkpoint every variable (vars.json) is read by name.
//   runScenarioFast(d64, imgDir, scenario, { log }) -> { checkpoints: { [hit]: { [varName]: [bytes], mem_<addr>: [...] } } }
// Seconds instead of minutes, and deterministic: the same build and scenario give the same answer every time.
import { Machine } from './machine.mjs';

export async function runScenarioFast(d64, imgDir, sc, { log = () => {}, setup, onReply, onEarly, onHit } = {}) {
  if (onReply || onEarly || onHit) throw new Error('scenario options setup / onReply / onEarly / onHit need x128 (HEADLESS=0)');
  const m = new Machine(d64, imgDir, { log });
  const hex = n => n.toString(16);
  m.boot(); if (setup) setup(m);
  const RI = m.addr('_readInput');
  const zp = m.vars.filter(v => v.seg === 'ZP');
  const out = {};
  let h = 0, driver = null, want = sc.hits;
  const poke = obj => { for (const [n, val] of Object.entries(obj)) { m.poke(n, val); if ((n === 'ctrlKeys' || n === 'keys' || n === 'numkeys') && [].concat(val).some(b => b)) m.poke('somethingToRead', 1); } };   // a key is a key scanned: readInput takes it at once
  const snapshot = () => {
    const snap = {};
    for (const x of m.vars) snap[x.name] = Array.from(m.m0.subarray(x.addr, x.addr + x.size));
    for (const [a, n, cr] of sc.extraMem ?? []) {
      const cur = m.cr; if (cr !== undefined) m.cr = cr;          // the CPU's view with that CR (the current one: as the monitor shows it, the I/O registers too)
      const b = new Array(n); for (let i = 0; i < n; i++) b[i] = m.rd((a + i) & 0xffff); m.cr = cur;
      snap[cr === undefined ? `mem_${hex(a)}` : `mem_${hex(a)}_${hex(cr)}`] = b;
    }
    return snap;
  };
  m.hooks[RI] = () => {
    h++;
    for (const e of sc.events ?? []) if (e.at === h) poke(e.poke);
    for (const hd of sc.holds ?? []) if (h >= hd.from && h < hd.to) poke(hd.poke);
    if (sc.driver) {
      if (!driver) { driver = sc.driver(); driver.next(); }
      const st = {}; for (const n of sc.stateVars) st[n] = m.m0[m.addr(n)];
      const r = driver.next(st); if (r.done) return 'stop'; if (r.value) poke(r.value);
    }
    if (sc.checkpoints.includes(h)) { out[h] = snapshot(); log(`  checkpoint ${h}: ${Object.keys(out[h]).length} variables`); }
    if (h >= want) return 'stop';
  };
  const budget = +(process.env.SCCYCLES ?? 3e9);
  if (!m.run(budget)) throw new Error(`scenario ${sc.name}: hit ${h} of ${sc.hits} after ${budget} cycles, pc $${hex(m.cpu.pc)}`);
  return { checkpoints: out, machine: m };
}

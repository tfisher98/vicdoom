// test-state.mjs -- game-state tests: run a scenario on a build and compare every non-volatile variable, by name, at every checkpoint, with a recorded baseline.
//   node mjs/test-state.mjs record   <d64> <imgDir> <scenario> [out.json]   run it, save the state (baseline: record from the ORIGINAL build once)
//   node mjs/test-state.mjs check    <d64> <imgDir> <scenario>             run it, compare with mjs/tests/baseline/<scenario>.json
//   node mjs/test-state.mjs volatile <d64> <imgDir> <scenario>             run it twice on the same build: whatever differs is timing-dependent (music position, raster
//                                                                          temporaries, ...) and is added to mjs/tests/volatile.json, which check and record skip
//   <imgDir> = the build's img dir holding syms.json and vars.json (mjs/build/img after link.mjs natural)
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { runScenario, compare } from './tools/scenario.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
const HERE = dirname(fileURLToPath(import.meta.url));
const VOL = join(HERE, 'tests/volatile.json'), BASE = n => join(HERE, 'tests/baseline', n + '.json');
const [cmd, d64, img, scn, out] = process.argv.slice(2);
const sc = SCENARIOS[scn]; if (!sc) { console.error(`scenarios: ${Object.keys(SCENARIOS).join(' ')}`); process.exit(2); }
const volatile = () => new Set(existsSync(VOL) ? JSON.parse(readFileSync(VOL, 'utf8')) : []);
// Variables whose VALUES legitimately depend on the layout are not compared by value: tables of addresses (vars.json marks them reloc) and the cc65 scratch registers,
// which hold leftover addresses (tests/layout-dependent.json). Variables changed ON PURPOSE are listed in tests/changed.json with the reason; re-record the baselines
// (record, from the new build) when a change of behaviour is meant. Everything else must equal the baseline.
const readList = f => JSON.parse(readFileSync(join(HERE, 'tests', f), 'utf8'));
const layoutDep = () => {
  const s = new Set(readList('layout-dependent.json'));
  for (const v of JSON.parse(readFileSync(join(img, 'vars.json'), 'utf8'))) if (v.reloc || v.overlay) s.add(v.name);   // tables of addresses; locals that share bytes with other functions' locals
  return s;
};
const skipSet = () => new Set([...(process.env.HEADLESS === '1' ? Object.keys(readList('headless.json')) : []), ...volatile(), ...layoutDep(), ...Object.keys(readList('changed.json')), ...(process.env.LINWALL === '1' ? Object.keys(readList('changed-linwall.json')) : []), ...Object.keys(readList('changed-charquad.json')), ...Object.keys(readList('changed-zpfloat.json'))]);
const log = m => console.log(m);
if (cmd === 'record') {
  const r = await runScenario(d64, img, sc, { log });
  mkdirSync(join(HERE, 'tests/baseline'), { recursive: true });
  writeFileSync(out ?? BASE(scn), JSON.stringify(r));
  console.log(`recorded ${scn}: ${Object.keys(r.checkpoints).length} checkpoints -> ${out ?? BASE(scn)}`);
} else if (cmd === 'volatile') {
  const a = await runScenario(d64, img, sc, { log }), b = await runScenario(d64, img, sc, { log });
  const { differ } = compare(a, b);
  const names = new Set([...volatile(), ...differ.map(d => d.name)]);
  writeFileSync(VOL, JSON.stringify([...names].sort(), null, 1));
  console.log(`${scn}: ${new Set(differ.map(d => d.name)).size} variables differ between two runs of the same build; volatile.json now has ${names.size}`);
} else if (cmd === 'check') {
  if (!existsSync(BASE(scn))) { console.error(`no baseline ${BASE(scn)}: record one from the original build first`); process.exit(2); }
  const base = JSON.parse(readFileSync(BASE(scn), 'utf8'));
  const r = await runScenario(d64, img, sc, { log });
  const skip = skipSet();
  const { compared, differ } = compare(base, r, skip);
  for (const d of differ.slice(0, +(process.env.DIFFMAX ?? 40))) console.log(`  DIFF hit ${d.at} ${d.name}: baseline ${JSON.stringify(d.a)} now ${JSON.stringify(d.b)}`);
  console.log(differ.length ? `${scn}: ${differ.length} of ${compared} variable values differ` : `${scn}: all ${compared} variable values equal the baseline (${Object.keys(base.checkpoints).length} checkpoints, ${skip.size} names skipped: volatile, layout-dependent or changed on purpose)`);
  process.exit(differ.length ? 1 : 0);
} else { console.error('usage: test-state.mjs record|check|volatile <d64> <imgDir> <scenario>'); process.exit(2); }

// test-summary.mjs <d64> <imgDir> -- the level ends the way the game does it (only _endLevel poked: the melt of a win, then the summary screen), on the headless machine. The summary screen and the loads run in the KERNAL
// mode (the ROM is mapped over $c000-$ffff), so nothing they run or read may live under the ROM: the machine throws when the CPU runs at $c000-$feff with the ROM mapped, and (STRICTROM, set here) when it reads there.
// The summary then waits for a key the machine has no keyboard to press: PASS is the screen's percentages rolled in without a throw, within the cycles of the budget (SCCYCLES, 6e8 here).
process.env.STRICTROM = '1'; process.env.SCCYCLES ??= '600000000';
const { runScenarioFast } = await import('./tools/scenfast.mjs');
const { SCENARIOS } = await import('./tests/scenarios.mjs');
const [d64, img] = process.argv.slice(2);
const sc = { name: 'summary', hits: 1700, events: [...SCENARIOS.level1.events, { at: 430, poke: { _endLevel: 1, _health: 100 } }], holds: [], checkpoints: [] };
let rolled = 0, timeBegan = 0;
const setup = m => { m.hooks[m.addr('_rollInPercentage')] = () => { rolled++; }; m.hooks[m.addr('_rollInTime')] = () => { timeBegan++; }; };
try { await runScenarioFast(d64, img, sc, { setup }); } catch (e) { if (!/^scenario summary: hit \d+ of \d+ after/.test(e.message)) { console.log('FAIL: ' + e.message.split('\n')[0]); process.exit(1); } }
const ok = rolled >= 1 && timeBegan >= 1;
console.log(`${ok ? 'PASS' : 'FAIL'}: the end of level 1 runs the melt and the summary screen (${rolled} percentages and ${timeBegan} times rolled in) with nothing under the ROM run or read in the KERNAL mode`);
process.exit(ok ? 0 : 1);

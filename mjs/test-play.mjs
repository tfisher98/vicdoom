// test-play.mjs <d64> <out.bin> -- drive a build through the game's own input path with monitor breakpoints and dump all 64K at the end.
//
// DETERMINISTIC: the script stops the machine at the k-th call of _readInput (once per frame) and pokes the keys the game would have scanned, so what the
// game sees depends on the call count, not on wall-clock time. Two builds that are the same program therefore end in the same 64K.
//   menu: RETURN (new game) -> RETURN (episode) -> RETURN (skill) ...  then walk forward, turn right, walk again
// usage: node mjs/test-play.mjs <d64> <out.bin> [hits]      -- the symbol table is read from the d64's sibling syms.json or ref labels (env SYMS=<json>)
import { readFileSync, writeFileSync, mkdtempSync, existsSync, copyFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { freePort, launch, textMonitor, LAUNCH_FLAGS } from './tools/vice.mjs';
const [d64, OUT, HITS = '900'] = process.argv.slice(2);
const SYMS = process.env.SYMS ? JSON.parse(readFileSync(process.env.SYMS, 'utf8')) : null;
const sym = n => { if (!SYMS?.[n]) throw new Error(`no symbol ${n} (set SYMS=<json>)`); return SYMS[n]; };
const hex = n => n.toString(16);
const ZP_KEYS = 0x34, ZP_CTRL = 0x35;                  // keys, ctrlKeys (zeropage.s)
const KEY_W = 0x08, KEY_L = 0x20, KEY_RETURN = 0x01;
// hit number -> [zp address, value]
const events = new Map([[60, [ZP_CTRL, KEY_RETURN]], [140, [ZP_CTRL, KEY_RETURN]], [220, [ZP_CTRL, KEY_RETURN]], [300, [ZP_CTRL, KEY_RETURN]]]);
const holds = [[420, 560, ZP_KEYS, KEY_W], [560, 600, ZP_KEYS, KEY_L], [600, 760, ZP_KEYS, KEY_W]];
const port = await freePort();
const tmp = mkdtempSync(join(tmpdir(), 'play-'));
const v = await launch([...LAUNCH_FLAGS, '-40col', '-warp', '-remotemonitor', '-remotemonitoraddress', `ip4://127.0.0.1:${port}`, '-autostart', resolve(d64)], { hardCapMs: 600000, label: 'play' });
try {
  const mon = await textMonitor(port, { replyMs: 300000 });
  const RI = sym('_readInput');
  await mon.cmd(`break ${hex(RI)}`);
  const trace = [];
  for (let h = 1; h <= +HITS; h++) {
    let o = await mon.cmd('x');
    // the machine can stop for other reasons early on (autostart attaching the disk enters the monitor): just resume
    for (let k = 0; k < 40 && mon.pcOf(o) !== RI; k++) o = await mon.cmd('x');
    if (mon.pcOf(o) !== RI) throw new Error(`hit ${h}: stopped at ${hex(mon.pcOf(o))}, not _readInput`);
    const ev = events.get(h); if (ev) await mon.cmd(`> ${hex(ev[0])} ${ev[1].toString(16)}`);
    for (const [a, b, zp, val] of holds) if (h >= a && h < b) await mon.cmd(`> ${hex(zp)} ${val.toString(16)}`);
    const clk = (/([0-9]+) *[\r\n]+\(C:/.exec(o) || [0, '?'])[1];
    if (h % 100 === 0) { const m = await mon.mem(0x57, 6); trace.push(`hit ${h} clk=${clk}: cameraX=${(m[0] | m[1] << 8).toString(16)} cameraY=${(m[2] | m[3] << 8).toString(16)} angle=${(await mon.mem(0x50, 1))[0].toString(16)}`); console.log(trace.at(-1)); }
  }
  await mon.cmd('delete');
  const f = join(tmp, 'm.bin');
  await mon.cmd(`bsave "${f.split(String.fromCharCode(92)).join('/')}" 0 0 ffff`);
  for (let t = 0; t < 400 && !existsSync(f); t++) await new Promise(r => setTimeout(r, 50));
  await new Promise(r => setTimeout(r, 400));
  copyFileSync(f, OUT);
  console.log(`saved ${OUT} (${readFileSync(OUT).length} bytes)`);
} finally { v.kill(); }
process.exit(0);

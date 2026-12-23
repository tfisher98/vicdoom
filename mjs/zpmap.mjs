// zpmap.mjs -- the zero page, byte by byte: who owns it, and which bytes the layout engine may hand to a game variable.
//   node mjs/zpmap.mjs        reads build/img-base/vars.json (named ZP variables), layout/zpprobe.json (zpprobe.mjs: what ROM code touched), and every literal zero-page operand in mjs/asm.
//                             writes mjs/layout/zp.json = { reserved, pool } -- the input of the layout engine.
//
// POLICY: the pool is every byte that nobody uses --
//   * $00/$01: the CPU port / MMU: never.
//   * named variables (zeropage.asm, cc65's runtime zero page): owned by their code.
//   * a literal zero-page address in an instruction (`lda $fb`): owned by whoever wrote it.
//   * every byte the KERNAL ROM READ OR WROTE after the game's code started (zpprobe: title menu, options, text screens, level loads, play, pause menu, automap, end of level,
//     victory, death). Nothing is reserved on a guess: a byte the scenarios never saw the ROM touch is free. (Coverage is therefore the probe's job: see its list of routines reached.)
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { owners } from './tools/zpowners.mjs';
const MJS = dirname(fileURLToPath(import.meta.url));
const owner = owners();
const probe = existsSync(join(MJS, 'layout/zpprobe.json')) ? JSON.parse(readFileSync(join(MJS, 'layout/zpprobe.json'), 'utf8')) : null;
if (!probe) { console.error('no layout/zpprobe.json: run mjs/zpprobe.mjs first'); process.exit(1); }
const romUse = new Map(probe.map(r => [r.addr, r]));
for (const [a, r] of romUse) { const how = `${r.reads ? 'reads' : ''}${r.reads && r.writes ? ' + ' : ''}${r.writes ? 'writes' : ''}`; owner[a] ??= `KERNAL ROM ${how} (${r.pcs.map(p => '$' + p).join(' ')})`; }
const pool = [], reserved = [];
for (let a = 0; a < 256; a++) (owner[a] ? reserved : pool).push(a);
mkdirSync(join(MJS, 'layout'), { recursive: true });
writeFileSync(join(MJS, 'layout/zp.json'), JSON.stringify({ pool, reserved: reserved.map(a => ({ addr: a, owner: owner[a] })) }, null, 1));
const hx = a => '$' + a.toString(16).padStart(2, '0');
console.log(`zero page: ${pool.length} bytes free for the layout engine, ${256 - pool.length} reserved`);
console.log('free:', pool.map(hx).join(' '));
const cnt = {}; for (const o of owner) if (o) { const k = o.replace(/ .*/, ''); cnt[k] = (cnt[k] ?? 0) + 1; }
console.log('reserved by:', JSON.stringify(cnt));
const L = Array.from({ length: 16 }, (_, r) => `$${(r * 16).toString(16).padStart(2, '0')}: ` + Array.from({ length: 16 }, (_, c) => { const a = r * 16 + c, o = owner[a]; return !o ? '.' : o.startsWith('var') ? 'v' : o.startsWith('literal') ? 'L' : o.startsWith('KERNAL') ? 'R' : 'X'; }).join(''));
console.log('map (. free, v named var, L literal operand, R the KERNAL read or wrote it, X cpu port):\n' + L.join('\n'));

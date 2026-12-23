// zpmap.mjs -- the zero page, byte by byte: who owns it, and which bytes the layout engine may hand to a game variable.
//   node mjs/zpmap.mjs        reads build/img-base/vars.json (named ZP variables), layout/zpprobe.json (zpprobe.mjs: ROM stores), and every literal zero-page operand in mjs/asm.
//                             writes mjs/layout/zp.json = { reserved, pool } -- the input of the layout engine.
//
// POLICY (conservative, as asked): the pool is only what is provably free --
//   * $00/$01: the CPU port / MMU: never.
//   * named variables (zeropage.asm, cc65's runtime zero page): owned by their code.
//   * a literal zero-page address in an instruction (`lda $fb`): owned by whoever wrote it.
//   * everything the KERNAL ROM was seen to WRITE after boot (zpprobe: title menu, level loads, play): reserved.
//   * everything from $90 up: reserved whether or not it was seen -- the KERNAL's own area (file parameters, I/O status, device tables, the screen editor's
//     pointers, the keyboard decode). The probe saw 32 bytes of it written during play and loading; the rest is held back because a path the scenarios did not
//     take (an error, the end-of-level screens, a cheat) may touch it.
//   * boot-time stores to $02-$8f are ignored: the game initialises its own zero page after the boot, and crt0 saves/restores $02-$1b.
import { readFileSync, readdirSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
const MJS = dirname(fileURLToPath(import.meta.url));
const owner = new Array(256).fill(null);
owner[0] = owner[1] = 'cpu port (never)';
const vars = JSON.parse(readFileSync(join(MJS, 'build/img-base/vars.json'), 'utf8')).filter(v => v.seg === 'ZP');
for (const v of vars) for (let a = v.addr; a < v.addr + v.size && a < 256; a++) owner[a] ??= `var ${v.name}`;
// literal zero-page operands: `lda $fb`, `sta ($fb),y`, `ldx $3a,y` ... (two hex digits, or one-byte values) in instruction operands
const lit = new Map();
const files = []; for (const d of ['', 'rt/']) for (const f of readdirSync(join(MJS, 'asm', d))) if (f.endsWith('.asm') && f !== '_equates.asm') files.push([d + f, join(MJS, 'asm', d, f)]);
const LITOP = /(?<![A-Za-z0-9_$#])\$([0-9a-fA-F]{2})(?![0-9a-fA-F])/g;
for (const [fname, path] of files) for (const raw of readFileSync(path, 'latin1').split(/\r?\n/)) {
  const t = raw.replace(/;.*$/, '').trim();
  const m = /^(?:[A-Za-z_][A-Za-z0-9_]*:\s*)?([a-z]{3})\s+(.*)$/.exec(t); if (!m || /^#/.test(m[2].trim())) continue;
  if (/^(bne|beq|bcc|bcs|bmi|bpl|bvc|bvs|jmp|jsr)$/.test(m[1])) continue;
  for (const x of m[2].matchAll(LITOP)) { const a = parseInt(x[1], 16); if (a >= 2) { const e = lit.get(a) ?? lit.set(a, new Set()).get(a); e.add(fname.replace(/\.asm$/, '')); } }
}
for (const [a, mods] of lit) owner[a] ??= `literal in ${[...mods].slice(0, 3).join(', ')}`;
// the KERNAL's writes after boot
const probe = existsSync(join(MJS, 'layout/zpprobe.json')) ? JSON.parse(readFileSync(join(MJS, 'layout/zpprobe.json'), 'utf8')) : [];
const rom = new Set(probe.filter(r => r.phases.some(p => p !== 'boot')).map(r => r.addr));
for (const a of rom) owner[a] = `KERNAL ROM writes (${probe.find(r => r.addr === a).pcs.map(p => '$' + p).join(' ')})`;
for (let a = 0x90; a < 256; a++) owner[a] ??= 'KERNAL area (reserved, not seen written)';
const pool = [], reserved = [];
for (let a = 0; a < 256; a++) (owner[a] ? reserved : pool).push(a);
mkdirSync(join(MJS, 'layout'), { recursive: true });
writeFileSync(join(MJS, 'layout/zp.json'), JSON.stringify({ pool, reserved: reserved.map(a => ({ addr: a, owner: owner[a] })) }, null, 1));
const hx = a => '$' + a.toString(16).padStart(2, '0');
console.log(`zero page: ${pool.length} bytes free for the layout engine, ${256 - pool.length} reserved`);
console.log('free:', pool.map(hx).join(' '));
const cnt = {}; for (const o of owner) if (o) { const k = o.replace(/ .*/, ''); cnt[k] = (cnt[k] ?? 0) + 1; }
console.log('reserved by:', JSON.stringify(cnt));
const L = Array.from({ length: 16 }, (_, r) => `$${(r * 16).toString(16).padStart(2, '0')}: ` + Array.from({ length: 16 }, (_, c) => { const a = r * 16 + c, o = owner[a]; return !o ? '.' : o.startsWith('var') ? 'v' : o.startsWith('literal') ? 'L' : o.startsWith('KERNAL ROM') ? 'R' : o.startsWith('KERNAL') ? 'k' : 'X'; }).join(''));
console.log('map (. free, v named var, L literal operand, R kernal wrote it, k kernal area held back, X cpu port):\n' + L.join('\n'));

// zpowners.mjs -- who owns each zero-page byte in the game's own code: the CPU port, the named zero-page variables (zeropage.asm, cc65's runtime zero page), and every literal
// zero-page operand in the asm (`lda $fb`, `sta ($fb),y`). Shared by zpmap.mjs (which builds the pool) and zpprobe.mjs (which only needs to look at the bytes nobody owns).
//   owners({ imgDir }) -> Array(256) of null | 'cpu port (never)' | 'var <name>' | 'literal in <module>, ...'
import { readFileSync, readdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
const MJS = join(dirname(fileURLToPath(import.meta.url)), '..');
export function owners({ imgDir = join(MJS, 'build/img-base') } = {}) {
  const owner = new Array(256).fill(null);
  owner[0] = owner[1] = 'cpu port (never)';
  const vars = JSON.parse(readFileSync(join(imgDir, 'vars.json'), 'utf8')).filter(v => v.seg === 'ZP' && !v.promoted);
  for (const v of vars) for (let a = v.addr; a < v.addr + v.size && a < 256; a++) owner[a] ??= `var ${v.name}`;
  // literal zero-page operands: `lda $fb`, `sta ($fb),y`, `ldx $3a,y` ... (two hex digits) in instruction operands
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
  // zero-page addresses used BY NAME: `KEY_COUNT = $d0` in rt/_equates.asm and `lda KEY_COUNT` in the code (the library and the game reach the KERNAL's variables this way)
  const eq = new Map();
  for (const raw of readFileSync(join(MJS, 'asm/rt/_equates.asm'), 'latin1').split(/\r?\n/)) {
    const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*\$([0-9a-fA-F]{2})\s*(?:;.*)?$/.exec(raw.trim()); if (m && parseInt(m[2], 16) >= 2) eq.set(m[1], parseInt(m[2], 16));
  }
  const byName = new Map();
  for (const [fname, path] of files) for (const raw of readFileSync(path, 'latin1').split(/\r?\n/)) {
    const t = raw.replace(/;.*$/, '').trim();
    const m = /^(?:[A-Za-z_][A-Za-z0-9_]*:\s*)?([a-z]{3})\s+(.*)$/.exec(t); if (!m || /^(bne|beq|bcc|bcs|bmi|bpl|bvc|bvs|jmp|jsr)$/.test(m[1])) continue;
    for (const id of m[2].match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? []) if (eq.has(id)) { const e = byName.get(id) ?? byName.set(id, new Set()).get(id); e.add(fname.replace(/\.asm$/, '')); }
  }
  for (const [id, mods] of byName) { const a = eq.get(id); owner[a] ??= `equate ${id} in ${[...mods].slice(0, 3).join(', ')}`; }
  return owner;
}

// cfg.mjs -- parse an ld65 memory configuration (MEMORY and SEGMENTS blocks): the layout constraints of the build.
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
export const CFG = join(dirname(fileURLToPath(import.meta.url)), '../../doom_c128_cc65.cfg');
export function parseCfg(path = CFG) {
  const txt = readFileSync(path, 'latin1').replace(/#.*$/gm, '');
  const block = n => new RegExp(`${n}\\s*\\{([\\s\\S]*?)\\n\\s*\\}`).exec(txt)[1];
  const attrs = s => { const o = {}; for (const m of s.matchAll(/(\w+)\s*=\s*("[^"]*"|[^,;\s]+)/g)) o[m[1]] = m[2].replace(/"/g, ''); return o; };
  const num = v => (v === undefined ? undefined : v.startsWith('$') ? parseInt(v.slice(1), 16) : parseInt(v, 10));
  const memory = [], segments = [];
  for (const l of block('MEMORY').split(';')) { const m = /^\s*(\w+)\s*:(.*)$/s.exec(l); if (!m) continue; const a = attrs(m[2]); memory.push({ name: m[1], start: num(a.start), size: num(a.size), file: a.file, fill: a.fill === 'yes', virtual: a.virtual === 'yes' }); }
  for (const l of block('SEGMENTS').split(';')) { const m = /^\s*(\w+)\s*:(.*)$/s.exec(l); if (!m) continue; const a = attrs(m[2]); segments.push({ name: m[1], load: a.load, run: a.run, type: a.type, align: num(a.align), optional: a.optional === 'yes' }); }
  return { memory, segments };
}

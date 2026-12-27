// pushpatch.mjs -- the development loop of asm/hrpush.asm off the machine: the module is assembled on its own against the symbols of a build (build/img/syms.json) and written into a dump of that build's memory over
// the old push-out's code (the old routines' bytes are dead then), its variables and table in the boot work area ($2680..: free once the game runs). tools/pushrig.mjs runs `_push_out` from the patched memory.
// The real build links the module the normal way (modules.json); this only saves the rebuild and the VICE dump for each edit.
import { readFileSync } from 'fs';
import { assemble } from './asm.mjs';
import { generate } from '../generators/index.mjs';

export function patchPush(img, mem, { asmFile = 'mjs/asm/hrpush.asm', codeAt = null, dataAt = 0x2680 } = {}) {
  const S = JSON.parse(readFileSync(`${img}/syms.json`, 'utf8'));
  codeAt ??= S._push_out_from_edge;
  const sec = { CODE: [], BSS: [], RODATA: [] }; let cur = 'CODE';
  for (const raw of readFileSync(asmFile, 'utf8').split(/\r?\n/)) {
    const t = raw.replace(/;.*$/, '').trim();
    if (/^!(ifopt|endif)/.test(t)) continue;
    let m;
    if ((m = /^!segment\s+(\w+)/.exec(t))) { cur = m[1]; continue; }
    if ((m = /^!gen\s+(\w+)/.exec(t))) { sec[cur].push(...generate(m[1])); continue; }
    sec[cur].push(raw);
  }
  const text = [...sec.CODE, ...sec.BSS, ...sec.RODATA].join('\n');
  const defined = new Set([...text.matchAll(/^([A-Za-z_][A-Za-z0-9_]*)\s*:/gm)].map(m => m[1]));
  const used = new Set(text.match(/[A-Za-z_][A-Za-z0-9_]*/g));
  const pre = []; for (const [k, v] of Object.entries(S)) if (used.has(k) && !defined.has(k) && v < 0x10000) pre.push(`${k} = ${v}`);
  const lines = [...pre, `* = ${codeAt}`, ...sec.CODE, `* = ${dataAt}`, ...sec.BSS, ...sec.RODATA];
  const r = assemble(lines, { origin: codeAt });
  for (let a = 0; a < 65536; a++) if (r.wrote[a]) mem[a] = r.mem[a];
  const labels = {}; for (const [k, v] of r.labels) labels[k] = v.v ?? v;
  const codeEnd = Math.max(...[...Array(65536).keys()].filter(a => r.wrote[a] && a < dataAt)) + 1;
  return { labels, codeEnd, bytes: [...r.wrote].filter(Boolean).length, dataEnd: Math.max(...[...Array(65536).keys()].filter(a => r.wrote[a] && a >= dataAt)) + 1 };
}

// blobs.mjs -- the separately loaded files that are assembled on their own at a fixed origin: levels 2-9 (map data, $ae00) and the music (3 voices, $b750).
// Each is a module of mjs/asm/levels or mjs/asm/music; the disk file is its bytes behind a two-byte load address.
//   node mjs/blobs.mjs        build them all and compare with the original's raw files (src/levels/e1mN, e1mNmus, intermus, victormus)
import { readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { assemble } from './tools/asm.mjs';
const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '..');
const MAP = 0xae00, MUSIC = 0xb750;
export const PRODUCTS = [
  ...[2, 3, 4, 5, 6, 7, 8, 9].map(n => ({ file: `pe1m${n}`, asm: `levels/e1m${n}`, origin: MAP, ref: `src/levels/e1m${n}` })),
  { file: 'pe1m0', asm: 'levels/e1m0', origin: MAP },      // the windows' test level (levels-src/e1m0.mjs), TESTLEVEL=1
  { file: 'pe1m0mus', asm: 'music/e1m1mus', origin: MUSIC },      // ... with the music of level 1
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => ({ file: `pe1m${n}mus`, asm: `music/e1m${n}mus`, origin: MUSIC, ref: `src/levels/e1m${n}mus` })),
  { file: 'pintermus', asm: 'music/intermus', origin: MUSIC, ref: 'intermus' },
  { file: 'pvictormus', asm: 'music/victormus', origin: MUSIC, ref: 'victormus' },
];
// the module's bytes at `origin` (every chunk, in file order: these modules are one block of data)
export const assembleBlob = p => {
  const lines = [{ text: `* = $${p.origin.toString(16)}`, src: 'blob' }];
  readFileSync(join(HERE, 'asm', p.asm + '.asm'), 'latin1').split(/\r?\n/).forEach((text, i) => { if (!/^!segment/.test(text)) lines.push({ text, src: `${p.asm}:${i + 1}` }); });
  const r = assemble(lines);
  return Buffer.from(r.mem.subarray(r.lo, r.hi));
};
export const withAddr = (addr, data) => Buffer.concat([Buffer.from([addr & 255, addr >> 8]), data]);
export const blobFile = p => withAddr(p.origin, assembleBlob(p));

if (process.argv[1]?.endsWith('blobs.mjs')) {
  let bad = 0, cmpd = 0;
  for (const p of PRODUCTS) {
    const b = assembleBlob(p), refp = p.ref ? join(ROOT, p.ref) : null;      // (the test level has no original)
    let msg = `${b.length} bytes`;
    if (refp && existsSync(refp)) { const w = readFileSync(refp); cmpd++; const same = w.length === b.length && w.equals(b); if (!same) bad++; msg += same ? '  == original' : `  DIFFERS from the original (${w.length} bytes)`; }
    console.log(`  ${p.file.padEnd(11)} ${msg}`);
  }
  console.log(bad ? `${bad} of ${cmpd} differ` : `all ${cmpd} blobs equal the original's raw files`);
  process.exit(bad ? 1 : 0);
}

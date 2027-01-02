// blobs.mjs -- the separately loaded files that are assembled on their own at a fixed origin: levels 2-9 (map data, $ae00) and the music (3 voices, $b854).
// Each is a module of mjs/asm/levels or mjs/asm/music; the disk file is its bytes behind a two-byte load address.
//   node mjs/blobs.mjs        build them all and compare with the original's raw files (src/levels/e1mN, e1mNmus, intermus, victormus)
import { readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { assemble } from './tools/asm.mjs';
const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '..');
const MAP = 0xae00, MUSIC = 0xb854;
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
// the original's level files have the older edgeTex (type in bits 7-6, property 5-3, texture 2-0); the levels of the game have type * 16 + appearance: the original's bytes, with the edgeTex table converted (tools/leveled/level.cjs fromOld), are what the assembled level must equal.
// The original's image (2380 bytes): secVerts 512, secEdges 512, the summary (numEdges at 1025), secretSectors, secNumVerts (to 1108), the objects (192), vertX vertY (140 each, 1300), edgeTex (1580), edgeSec1, edgeSec2, edgeLen (200 each).
// The game's image (2644): the same with the table of the sectors' colour schemes (64 zeros) after secNumVerts, the vertex tables of 160 and the edge tables of 240 (padded with zeros).
export const convertOriginal = w => {
  const LL = createRequire(import.meta.url)(join(HERE, 'tools/leveled/level.cjs')), o = Buffer.from(w), L = { numEdges: o[1025], tex: Array.from(o.subarray(1580, 1780)), s1: Array.from(o.subarray(1780, 1980), v => v << 24 >> 24), s2: Array.from(o.subarray(1980, 2180), v => v << 24 >> 24) };
  LL.fromOld(L); const z = n => Buffer.alloc(n);
  return Buffer.concat([o.subarray(0, 1108), z(64), o.subarray(1108, 1300), o.subarray(1300, 1440), z(20), o.subarray(1440, 1580), z(20), Buffer.from(L.tex.slice(0, 200)), z(40), o.subarray(1780, 1980), z(40), o.subarray(1980, 2180), z(40), o.subarray(2180, 2380), z(40)]);
};
export const withAddr = (addr, data) => Buffer.concat([Buffer.from([addr & 255, addr >> 8]), data]);
export const blobFile = p => withAddr(p.origin, assembleBlob(p));

if (process.argv[1]?.endsWith('blobs.mjs')) {
  let bad = 0, cmpd = 0;
  for (const p of PRODUCTS) {
    const b = assembleBlob(p), refp = p.ref ? join(ROOT, p.ref) : null;      // (the test level has no original)
    let msg = `${b.length} bytes`;
    if (refp && existsSync(refp)) { const w = p.file.startsWith('pe1m') && !p.file.endsWith('mus') ? convertOriginal(readFileSync(refp)) : readFileSync(refp); cmpd++; const same = w.length === b.length && w.equals(b); if (!same) bad++; msg += same ? (w.length === 2380 ? '  == original (edgeTex converted)' : '  == original') : `  DIFFERS from the original (${w.length} bytes)`; }
    console.log(`  ${p.file.padEnd(11)} ${msg}`);
  }
  console.log(bad ? `${bad} of ${cmpd} differ` : `all ${cmpd} blobs equal the original's raw files`);
  process.exit(bad ? 1 : 0);
}

// build.mjs -- the whole port: asm -> images (link.mjs natural) -> exomizer sfx -> doom128.d64, with no cc65 anywhere.
//   node mjs/build.mjs [out.d64]
// The disk is make128.bat's: same file names, same order. Files that make128.bat made with prepend_load_address are made here by prepending the
// two address bytes; levels 2-9 and all music are assembled from mjs/asm/levels and mjs/asm/music (blobs.mjs); the text screens are raw files in mjs/assets/text.
import { execFileSync } from 'child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
await import('./vendor/lest/src/d64lib.js');
import { PRODUCTS, blobFile } from './blobs.mjs';
const HERE = dirname(fileURLToPath(import.meta.url));
const EXO = process.env.EXOMIZER || 'D:/retro/exomizer/win32/exomizer.exe';
const LAYOUT = process.argv.includes('--layout');   // the layout engine on: images in build/img-layout, disk build/doom128-layout.d64
const MERGE = process.env.MERGE === '1';   // stackcode, sluts, lowcode, hicode are in the main image: no disk files for them
const VARIANT = LAYOUT || MERGE || process.env.FIXDRAW === '1' || process.argv.includes('--variant') || (process.env.MULTAB ?? 'runtime') !== 'runtime';   // not the cc65 layout: separate images and disk
const out = process.argv.find((a, i) => i > 1 && !a.startsWith('--')) || join(HERE, VARIANT ? 'build/doom128-layout.d64' : 'build/doom128.d64');
const IMGDIR = VARIANT ? 'build/img-layout' : 'build/img';

// 1. link: the asm modules -> the images the cfg describes
const r = execFileSync(process.execPath, [join(HERE, 'link.mjs'), 'natural', ...(LAYOUT ? ['layout'] : VARIANT ? ['variant'] : [])], { encoding: 'utf8' });
const last = r.trim().split('\n').at(-1);
if (!/^natural: (all |\d+ files written)/.test(last)) { console.error(r); throw new Error('link failed or differs from the original: ' + last); }
console.log(last);
const img = f => readFileSync(join(HERE, IMGDIR, f));
// 2. the main program, packed into a self-starting BASIC-launched executable for the C128
mkdirSync(join(HERE, 'build'), { recursive: true });
const packed = join(HERE, VARIANT ? 'build/doom128-layout.prg' : 'build/doom128.prg');
execFileSync(EXO, ['sfx', 'basic', '-t128', '-o', packed, join(HERE, IMGDIR, 'doom_u128.prg')], { stdio: 'pipe' });
// 3. data files with a load address in front
const withAddr = (addr, data) => Buffer.concat([Buffer.from([addr & 255, addr >> 8]), data]);
const text = f => withAddr(0xbe00, readFileSync(join(HERE, 'assets/text', f)));
const blob = name => blobFile(PRODUCTS.find(p => p.file === name));      // levels 2-9 and the music: assembled from mjs/asm/levels, mjs/asm/music
const files = [
  ['doom128.prg', readFileSync(packed)], ['ptextures', withAddr(0xa000, img('textures'))],
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => [`pe1m${n}`, n === 1 ? withAddr(0xae00, img('e1m1')) : blob(`pe1m${n}`)]),
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => [`pe1m${n}mus`, n === 1 ? withAddr(0xb750, img('e1m1mus')) : blob(`pe1m${n}mus`)]),
  ['pintermus', blob('pintermus')], ['pvictormus', blob('pvictormus')],
  ...(MERGE ? [] : [['psluts', withAddr(0x0f00, img('sluts'))]]), ['psounds', withAddr(0xba70, img('sounds'))], ...(MERGE ? [] : [['plowcode', withAddr(0x1140, img('lowcode'))]]),
  ...(MERGE ? [] : [['phicode', withAddr(0xad00, img('hicode'))], ['pstackcode', withAddr(0x0100, img('stackcode'))]]),
  ['phelp.txt', text('help.txt')], ['pvictory1.txt', text('victory1.txt')], ['pvictory2.txt', text('victory2.txt')],
  ['pcredits.txt', text('credits.txt')], ['porder.txt', text('order.txt')],
];
const d = D64.createEmpty('doom', '2a');
for (const [name, data] of files) d.writeFile(name, new Uint8Array(data), D64.FILE_TYPE_PRG);
writeFileSync(out, Buffer.from(new Uint8Array(await d.toBlob().arrayBuffer())));
console.log(`${out}: ${files.length} files, ${d.getFreeBlocks()} blocks free`);

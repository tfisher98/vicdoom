// build.mjs -- the whole game: asm -> images (link.mjs) -> exomizer sfx -> build/doom128.d64, with no cc65 anywhere.
//   node mjs/build.mjs [out.d64]          (LAYOUT=0 / MERGE=0 / MULTAB=static: see link.mjs)
// The disk: the packed main program, the textures, levels 1-9 and their music, the intermission/victory music, the sounds and the text screens. With MERGE (the default)
// stackcode, sluts, lowcode and hicode are inside the main program, so they are not files. Levels 2-9 and all music are assembled from mjs/asm/levels and
// mjs/asm/music (blobs.mjs); the text screens are raw files in mjs/assets/text.
import { execFileSync } from 'child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
await import('./vendor/lest/src/d64lib.js');
import { PRODUCTS, blobFile } from './blobs.mjs';
import { cqstride, cqxlate } from './generators/charquad.mjs';
import { hrSkyImage, SKY_ADDR, SKY_ENTRY } from './generators/sky.mjs';
import { hrDataImage, DATA_ADDR, hrObjImage, OBJ_ADDR, hrPairxImage, PAIRX_ADDR, CQ_FNB, CQ_ROWS } from './generators/charhalf.mjs';
const HERE = dirname(fileURLToPath(import.meta.url));
const EXO = process.env.EXOMIZER || 'D:/retro/exomizer/win32/exomizer.exe';
const MERGE = process.env.MERGE !== '0';
const CQ = process.env.CHARQUAD === '1';
const BD = process.env.BUILD_VARIANT ? `build/${process.env.BUILD_VARIANT}` : 'build';      // BUILD_VARIANT=name: build/name/ instead of build/
const out = process.argv.find((a, i) => i > 1 && !a.startsWith('--')) || join(HERE, BD, 'doom128.d64');

// 1. link: the asm modules -> the images the memory map describes
const r = execFileSync(process.execPath, [join(HERE, 'link.mjs')], { encoding: 'utf8' });
const last = r.trim().split('\n').at(-1);
if (!/^link: /.test(last)) { console.error(r); throw new Error('link failed: ' + last); }
for (const l of r.trim().split('\n')) if (/^(zero page|  instructions|  merged|  placed|    )/.test(l)) console.log(l);
console.log(last);
const img = f => readFileSync(join(HERE, BD, 'img', f));
const imgOr = f => existsSync(join(HERE, BD, 'img', f)) ? img(f) : Buffer.from([0]);
// 2. the main program, packed into a self-starting BASIC-launched executable for the C128
mkdirSync(join(HERE, BD), { recursive: true });
const packed = join(HERE, BD, 'doom128.prg');
execFileSync(EXO, ['sfx', 'basic', '-t128', '-o', packed, join(HERE, BD, 'img/doom_u128.prg')], { stdio: 'pipe' });
// 3. data files with a load address in front
const withAddr = (addr, data) => Buffer.concat([Buffer.from([addr & 255, addr >> 8]), data]);
const text = f => withAddr(0xbe00, readFileSync(join(HERE, 'assets/text', f)));
const blob = name => blobFile(PRODUCTS.find(p => p.file === name));      // levels 2-9 and the music: assembled from mjs/asm/levels, mjs/asm/music
// HALFRES: the data file of bank 1's table pages, with the routines of the pairs that have a range of rows in the free bytes of its first page (generators/charhalf.mjs hrPairxImage): they call into the pair loop's rows, whose addresses are the link's
const hrData = () => {
  const d = hrDataImage(cqxlate()), S = JSON.parse(img('syms.json').toString());
  for (const [k, v] of Object.entries({ cqREa: 0x0336, cqRn: 0x0310, cqFnb: CQ_FNB, cqRows: CQ_ROWS, cqBack: 0x03b3 + 51 })) if (S[k] !== v) throw new Error(`pair routines: ${k} is $${S[k]?.toString(16)} in the link, $${v.toString(16)} in generators/charhalf.mjs`);
  const p = hrPairxImage(Array.from({ length: 21 }, (_, k) => { if (S['cqdp' + k] === undefined) throw new Error('no label cqdp' + k); return S['cqdp' + k]; })), at = PAIRX_ADDR - DATA_ADDR;
  if (S.cqDrawPairW !== PAIRX_ADDR) throw new Error(`cqDrawPairW is $${S.cqDrawPairW?.toString(16)} in the link`);
  if (d.slice(at, at + p.size).some(b => b)) throw new Error('the page $b000 is not free where the pair routines go');
  d.set(p.bytes, at); return d;
};
const files = [
  ['doom128.prg', readFileSync(packed)], ['ptextures', withAddr(0xa000, img('textures'))],
  ...(process.env.TESTLEVEL === '1' ? [['pe1m0', blob('pe1m0')], ['pe1m0mus', blob('pe1m0mus')]] : []),      // the windows' test level
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => [`pe1m${n}`, n === 1 ? withAddr(0xae00, img('e1m1')) : blob(`pe1m${n}`)]),
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => [`pe1m${n}mus`, n === 1 ? withAddr(0xb854, img('e1m1mus')) : blob(`pe1m${n}mus`)]),
  ...(CQ ? [['pcqdata', process.env.HALFRES === '1' ? withAddr(DATA_ADDR, Buffer.from(hrData())) : withAddr(0xa800, Buffer.from([...cqstride(), ...cqxlate()]))]] : []),   // CHARQUAD: stride tables + xlate, loaded into bank 1 at $a800
  ...(CQ && process.env.HALFRES === '1' ? [['pcqsky', withAddr(SKY_ADDR, Buffer.from(hrSkyImage().bytes))]] : []),   // HALFRES: the skybox routine and tables (the colour scheme 3), into bank 1
  ...(CQ && process.env.HALFRES === '1' ? [['pcqobj', withAddr(OBJ_ADDR, Buffer.from(hrObjImage().img))]] : []),   // HALFRES: the transparent objects' drawing routines, into bank 1
  ...(CQ && process.env.HALFRES === '1' ? [['phigha', withAddr(0xc000, imgOr('phigha'))], ['phighb', withAddr(0xe000, imgOr('phighb'))]] : []),   // HALFRES: the code under the KERNAL ROM (layout/place.json); a byte of padding when none is placed
  ['pintermus', blob('pintermus')], ['pvictormus', blob('pvictormus')],
  ...(MERGE ? [] : [['psluts', withAddr(0x0f00, img('sluts'))]]), ['psounds', withAddr(0xbb74, img('sounds'))], ...(MERGE ? [] : [['plowcode', withAddr(0x1140, img('lowcode'))]]),
  ...(MERGE ? [] : [['phicode', withAddr(0xad00, img('hicode'))], ['pstackcode', withAddr(0x0100, img('stackcode'))]]),
  ['phelp.txt', text('help.txt')], ['pvictory1.txt', text('victory1.txt')], ['pvictory2.txt', text('victory2.txt')],
  ['pcredits.txt', text('credits.txt')], ['porder.txt', text('order.txt')],
];
const d = D64.createEmpty('doom', '2a');
for (const [name, data] of files) d.writeFile(name, new Uint8Array(data), D64.FILE_TYPE_PRG);
writeFileSync(out, Buffer.from(new Uint8Array(await d.toBlob().arrayBuffer())));
console.log(`${out}: ${files.length} files, ${d.getFreeBlocks()} blocks free, main program ${readFileSync(packed).length} bytes packed`);

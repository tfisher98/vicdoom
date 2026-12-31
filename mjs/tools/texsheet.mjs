// texsheet.mjs [out.html] -- a self-contained HTML page of every texture of the game (26 x 128 bytes: 16 columns x 32 rows, 2 bits a pixel, the bottom row first, four columns a byte, the leftmost in the high bits), each with
// its mirror image where the game draws one: an enemy's walking texture (_state_texture $48 $4B $4E $51 = textures 8, 11, 14, 17 with bit 6 set) is drawn mirrored on alternate frames (display_geometry.asm drawObject, dobFlip).
// The pixels are the HALFRES build's (generators/charhalf.mjs hrtextures: the original's orange and blue swapped) and so are its colours: pattern 00 black ($d021), 01 yellow ($d022 = 7), 10 blue ($d023 = 6), 11 the colour RAM
// cell of the column pair: per texture for the walls and the enemies (TEX_COL, red where there is none), per object type for the pieces of the sprite sheets (hrtypecol: the armors green and cyan, the health kit and the
// white key card, the demon corpse purple, the rest red).
import { writeFileSync } from 'fs';
import { hrtextures, TEX_COL, hrtypecol, OBJ_TYPES, T_TEX, T_SY, T_HT, T_W, T_SX } from '../generators/charhalf.mjs';
const out = process.argv[2] ?? 'textures.html';
const raw = Uint8Array.from(hrtextures()), N = raw.length / 128;
const NAMES = ['panel', 'sewerwall', 'techwall', 'tile', 'grate', 'switch', 'door', 'doortrak',
  'poswalk', 'posatk', 'pospain', 'imp', 'impatk', 'imppain', 'demon', 'demonatk', 'demonpain', 'caco', 'cacopain', 'cacodead',
  'corpses', 'techcolumn', 'armor', 'items', 'barrelskulls', 'barxpld'];
const KIND = t => t < 8 ? 'wall' : t < 19 ? 'enemy' : t === 21 ? 'solid object' : 'sprite sheet';
const FLIPPED = new Set([8, 11, 14, 17]);
const tex = Array.from({ length: N }, (_, t) => Array.from({ length: 32 }, (_, r) => Array.from({ length: 16 }, (_, c) => (raw[t * 128 + (c >> 2) * 32 + (31 - r)] >> (6 - 2 * (c & 3))) & 3)));   // [row top first][column]
// the colour of the pattern 11 of every pixel (0-7, the colour RAM cell's low bits): the texture's (red by default), a sprite sheet's pieces their object type's
const RED = 2, tcol = hrtypecol();
const cl = Array.from({ length: N }, (_, t) => { const c = new Array(512).fill(TEX_COL[t] ?? RED);
  for (const ty of OBJ_TYPES) { if (T_TEX[ty] !== t || tcol[ty] === 0xff) continue; const r1 = 31 - T_SY[ty], w = ty >= 8 && ty <= 11 ? 8 : T_W[ty] || 16;      // (the key cards and the health kit: the left or the right 8 columns of their sheet rows)
    for (let r = r1 - T_HT[ty] + 1; r <= r1; r++) for (let x = T_SX[ty]; x < Math.min(16, T_SX[ty] + w); x++) c[r * 16 + x] = tcol[ty] & 7; }
  return c.join(''); });
const data = tex.map((px, t) => ({ t, name: NAMES[t] ?? `texture ${t}`, kind: KIND(t), flipped: FLIPPED.has(t), px: px.map(r => r.join('')).join(''), cl: cl[t] }));
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>vicdoom textures</title>
<style>
:root{--bg:#f4f1ea;--fg:#1d1b17;--mut:#6b655a;--card:#fffdf8;--line:#d8d2c4;--acc:#7a4b1d}
@media (prefers-color-scheme:dark){:root{--bg:#16140f;--fg:#ece7da;--mut:#9b9482;--card:#201d16;--line:#3a3629;--acc:#e0a867}}
body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.4 system-ui,sans-serif;padding:24px max(16px,env(safe-area-inset-left))}
h1{margin:0 0 4px;font-size:22px}h2{margin:28px 0 10px;font-size:16px;color:var(--acc)}
p{margin:4px 0;color:var(--mut);max-width:80ch}
.bar{display:flex;gap:16px;flex-wrap:wrap;align-items:center;margin:14px 0}
.sw{display:inline-block;width:12px;height:12px;border:1px solid var(--line);vertical-align:-2px;margin-right:4px}
.grid{display:flex;flex-wrap:wrap;gap:12px}
.card{background:var(--card);border:1px solid var(--line);border-radius:6px;padding:10px;min-width:0}
.card .t{font-weight:600}.card .k{color:var(--mut);font-size:12px;margin-bottom:6px}
.pair{display:flex;gap:10px}.pair figure{margin:0}.pair figcaption{font-size:11px;color:var(--mut);margin-top:3px}
canvas{image-rendering:pixelated;display:block;border:1px solid var(--line);background:repeating-conic-gradient(#8884 0 25%,#0000 0 50%) 0 0/8px 8px}
</style></head><body>
<h1>vicdoom textures</h1>
<p>${N} textures from the <code>textures</code> file: 16 columns x 32 rows, 2 bits a pixel. Where the game draws a mirror image it is shown beside the original: the four walking enemies (textures 8, 11, 14, 17) are mirrored on alternate frames.
Colour 00 is transparent in the sprite sheets and objects (shown as the checker); in walls it is black. These are the HALFRES build's colours: pattern 11 takes the colour of the column pair's colour RAM cell, chosen per texture (the demons purple, the others red) and, in the sprite sheets, per object (the armors green and cyan, the health kit and the white key card white, the cyan key card cyan, the demon corpse purple, the rest red).</p>
<div class="bar"><span><i class="sw" style="background:#000"></i>00 black</span><span><i class="sw" style="background:#b8c76f"></i>01 yellow</span><span><i class="sw" style="background:#352879"></i>10 blue</span><span>11 the cell's colour: <i class="sw" style="background:#68372b"></i>red <i class="sw" style="background:#fff"></i>white <i class="sw" style="background:#70a4b2"></i>cyan <i class="sw" style="background:#6f3d86"></i>purple <i class="sw" style="background:#588d43"></i>green</span>
<label>scale <input id="sc" type="range" min="3" max="14" value="8"></label><label><input id="tr" type="checkbox" checked> 00 transparent in sheets</label></div>
<div id="root"></div>
<script>
const D=${JSON.stringify(data)},COL=[[0,0,0],[184,199,111],[53,40,121],null],CELL=[[0,0,0],[255,255,255],[104,55,43],[112,164,178],[111,61,134],[88,141,67]],GROUPS=[['Walls','wall'],['Enemies','enemy'],['Solid object','solid object'],['Sprite sheets','sprite sheet']];
function draw(cv,px,cl,s,flip,tr){cv.width=16*s;cv.height=32*s;const g=cv.getContext('2d');for(let r=0;r<32;r++)for(let c=0;c<16;c++){const v=+px[r*16+(flip?15-c:c)];if(v===0&&tr)continue;g.fillStyle='rgb('+(v===3?CELL[+cl[r*16+(flip?15-c:c)]]:COL[v])+')';g.fillRect(c*s,r*s,s,s)}}
function render(){const s=+sc.value,root=document.getElementById('root');root.textContent='';
for(const[title,kind]of GROUPS){const h=document.createElement('h2');h.textContent=title;root.append(h);const gr=document.createElement('div');gr.className='grid';
for(const d of D.filter(d=>d.kind===kind)){const card=document.createElement('div');card.className='card';
card.innerHTML='<div class="t">'+d.t+' '+d.name+'</div><div class="k">'+d.kind+(d.flipped?', drawn mirrored too':'')+'</div>';
const pair=document.createElement('div');pair.className='pair';
for(const flip of d.flipped?[0,1]:[0]){const f=document.createElement('figure'),cv=document.createElement('canvas');draw(cv,d.px,d.cl,s,flip,tr.checked&&kind!=='wall');const cap=document.createElement('figcaption');cap.textContent=flip?'mirrored':(d.flipped?'as stored':'');f.append(cv,cap);pair.append(f)}
card.append(pair);gr.append(card)}root.append(gr)}}
sc.oninput=tr.onchange=render;render();
</script></body></html>`;
writeFileSync(out, html);
console.log(`${N} textures, ${FLIPPED.size} with a mirror image -> ${out}`);

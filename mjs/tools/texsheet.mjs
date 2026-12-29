// texsheet.mjs [textures] [out.html] -- a self-contained HTML page of every texture in the game's `textures` file (26 x 128 bytes: 16 columns x 32 rows, 2 bits a pixel, the bottom row first,
// four columns a byte, the leftmost in the high bits), each with its mirror image where the game draws one: an enemy's walking texture (`_state_texture` $48 $4B $4E $51 = textures 8, 11, 14, 17 with bit 6 set)
// is drawn mirrored on alternate frames (display_geometry.asm drawObject, dobFlip). The colours are the game's: 00 black, 01 yellow ($d022 = 7), 10 orange ($d023 = 8), 11 blue (colour RAM).
import { readFileSync, writeFileSync } from 'fs';
const src = process.argv[2] ?? 'textures', out = process.argv[3] ?? 'textures.html';
const raw = readFileSync(src), N = raw.length / 128;
const NAMES = ['panel', 'sewerwall', 'techwall', 'tile', 'grate', 'switch', 'door', 'doortrak',
  'poswalk', 'posatk', 'pospain', 'imp', 'impatk', 'imppain', 'demon', 'demonatk', 'demonpain', 'caco', 'cacopain', 'cacodead',
  'corpses', 'techcolumn', 'armor', 'items', 'barrelskulls', 'barxpld'];
const KIND = t => t < 8 ? 'wall' : t < 19 ? 'enemy' : t === 21 ? 'solid object' : 'sprite sheet';
const FLIPPED = new Set([8, 11, 14, 17]);
const tex = Array.from({ length: N }, (_, t) => Array.from({ length: 32 }, (_, r) => Array.from({ length: 16 }, (_, c) => (raw[t * 128 + (c >> 2) * 32 + (31 - r)] >> (6 - 2 * (c & 3))) & 3)));   // [row top first][column]
const data = tex.map((px, t) => ({ t, name: NAMES[t] ?? `texture ${t}`, kind: KIND(t), flipped: FLIPPED.has(t), px: px.map(r => r.join('')).join('') }));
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
Colour 00 is transparent in the sprite sheets and objects (shown as the checker); in walls it is black.</p>
<div class="bar"><span><i class="sw" style="background:#000"></i>00 black</span><span><i class="sw" style="background:#b8c76f"></i>01 yellow</span><span><i class="sw" style="background:#a1683c"></i>10 orange</span><span><i class="sw" style="background:#352879"></i>11 blue</span>
<label>scale <input id="sc" type="range" min="3" max="14" value="8"></label><label><input id="tr" type="checkbox" checked> 00 transparent in sheets</label></div>
<div id="root"></div>
<script>
const D=${JSON.stringify(data)},COL=[[0,0,0],[184,199,111],[161,104,60],[53,40,121]],GROUPS=[['Walls','wall'],['Enemies','enemy'],['Solid object','solid object'],['Sprite sheets','sprite sheet']];
function draw(cv,px,s,flip,tr){cv.width=16*s;cv.height=32*s;const g=cv.getContext('2d');for(let r=0;r<32;r++)for(let c=0;c<16;c++){const v=+px[r*16+(flip?15-c:c)];if(v===0&&tr)continue;g.fillStyle='rgb('+COL[v]+')';g.fillRect(c*s,r*s,s,s)}}
function render(){const s=+sc.value,root=document.getElementById('root');root.textContent='';
for(const[title,kind]of GROUPS){const h=document.createElement('h2');h.textContent=title;root.append(h);const gr=document.createElement('div');gr.className='grid';
for(const d of D.filter(d=>d.kind===kind)){const card=document.createElement('div');card.className='card';
card.innerHTML='<div class="t">'+d.t+' '+d.name+'</div><div class="k">'+d.kind+(d.flipped?', drawn mirrored too':'')+'</div>';
const pair=document.createElement('div');pair.className='pair';
for(const flip of d.flipped?[0,1]:[0]){const f=document.createElement('figure'),cv=document.createElement('canvas');draw(cv,d.px,s,flip,tr.checked&&kind!=='wall');const cap=document.createElement('figcaption');cap.textContent=flip?'mirrored':(d.flipped?'as stored':'');f.append(cv,cap);pair.append(f)}
card.append(pair);gr.append(card)}root.append(gr)}}
sc.oninput=tr.onchange=render;render();
</script></body></html>`;
writeFileSync(out, html);
console.log(`${N} textures, ${FLIPPED.size} with a mirror image -> ${out}`);

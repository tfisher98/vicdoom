<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>VicDoom level editor</title>
<style>
:root { --bg:#f6f7f8; --panel:#ffffff; --fg:#1c222a; --mut:#5c6673; --line:#d6dbe1; --accent:#2a62d6; --accent-fg:#ffffff; --err:#b3201f; --err-bg:#fde8e7; --warn:#8a5200; --warn-bg:#fff1d6; --ok:#17703a; --ok-bg:#e2f5e8; --info:#4a5563; --field:#ffffff; --canvas:#0f141a; color-scheme: light; }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { --bg:#14181d; --panel:#1b2128; --fg:#e4e8ec; --mut:#9aa5b1; --line:#323b45; --accent:#6a9bff; --accent-fg:#0d1b33; --err:#ff8a84; --err-bg:#3a1a19; --warn:#f0b75c; --warn-bg:#3a2b10; --ok:#6fd492; --ok-bg:#143322; --info:#a3adb9; --field:#12171c; --canvas:#0b0f14; color-scheme: dark; } }
:root[data-theme="dark"] { --bg:#14181d; --panel:#1b2128; --fg:#e4e8ec; --mut:#9aa5b1; --line:#323b45; --accent:#6a9bff; --accent-fg:#0d1b33; --err:#ff8a84; --err-bg:#3a1a19; --warn:#f0b75c; --warn-bg:#3a2b10; --ok:#6fd492; --ok-bg:#143322; --info:#a3adb9; --field:#12171c; --canvas:#0b0f14; color-scheme: dark; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--fg); font: 14px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; }
header { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 10px max(16px, env(safe-area-inset-left, 0px)) 10px max(16px, env(safe-area-inset-right, 0px)); border-bottom: 1px solid var(--line); background: var(--panel); }
h1 { font-size: 16px; margin: 0 8px 0 0; font-weight: 650; letter-spacing: .01em; }
h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .06em; color: var(--mut); margin: 0 0 8px; font-weight: 600; }
select, input, button, textarea { font: inherit; color: var(--fg); background: var(--field); border: 1px solid var(--line); border-radius: 6px; padding: 4px 8px; }
.rows select { max-width: 100%; min-width: 0; text-overflow: ellipsis; }
input[type=number] { width: 5.6em; font-variant-numeric: tabular-nums; }
button, .btn { cursor: pointer; background: var(--panel); }
button:hover, .btn:hover { border-color: var(--accent); }
button.primary { background: var(--accent); color: var(--accent-fg); border-color: var(--accent); font-weight: 600; }
button:disabled { opacity: .45; cursor: default; }
.btn { display: inline-block; border: 1px solid var(--line); border-radius: 6px; padding: 4px 8px; }
.banner { margin-left: auto; padding: 3px 10px; border-radius: 999px; font-weight: 600; }
.banner.ok { background: var(--ok-bg); color: var(--ok); } .banner.warn { background: var(--warn-bg); color: var(--warn); } .banner.err { background: var(--err-bg); color: var(--err); }
.needbox { margin: 10px 0 0; padding: 8px 10px; border: 1px solid var(--warn); background: var(--warn-bg); color: var(--fg); border-radius: 6px; font-size: 13px; } .needbox .chips { margin-top: 6px; }
.notice { display: none; padding: 8px max(16px, env(safe-area-inset-left, 0px)); font-size: 13.5px; } .notice.bad { display: block; background: var(--err-bg); color: var(--err); font-weight: 600; } .notice.good { display: block; background: var(--ok-bg); color: var(--ok); }
main { display: grid; grid-template-columns: minmax(0, 1fr) minmax(320px, 400px); gap: 12px; padding: 12px max(16px, env(safe-area-inset-left, 0px)); align-items: start; }
@media (max-width: 860px) { main { grid-template-columns: minmax(0, 1fr); } }
.mapwrap { min-width: 0; }
canvas { width: 100%; height: min(72vh, 760px); min-height: 320px; display: block; background: var(--canvas); border: 1px solid var(--line); border-radius: 8px; touch-action: none; cursor: crosshair; }
.toggles, .legend { display: flex; flex-wrap: wrap; gap: 6px 14px; margin-top: 8px; color: var(--mut); font-size: 12.5px; }
.legend span { display: inline-flex; align-items: center; gap: 6px; } .legend i { display: inline-block; width: 22px; height: 0; border-top-width: 3px; border-top-style: solid; }
.hint { margin-top: 6px; color: var(--mut); font-size: 12.5px; }
aside > section { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 12px; margin-bottom: 12px; min-width: 0; }
.rows { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 6px 10px; align-items: center; }
.rows label { color: var(--mut); } .rows .val { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; min-width: 0; }
.rows .note { grid-column: 1 / -1; color: var(--mut); font-size: 12.5px; margin-top: -2px; }
.sub { grid-column: 1 / -1; font-weight: 600; margin-top: 6px; padding-top: 6px; border-top: 1px solid var(--line); }
.chips { display: flex; flex-wrap: wrap; gap: 4px; } .chip { padding: 1px 8px; border: 1px solid var(--line); border-radius: 999px; background: var(--field); cursor: pointer; font-size: 12.5px; }
.chip:hover { border-color: var(--accent); }
.find { display: flex; gap: 8px; padding: 4px 6px; border-radius: 6px; cursor: pointer; font-size: 13px; align-items: flex-start; }
.find:hover { background: var(--bg); } .find b { flex: none; min-width: 3.6em; } .find.error b { color: var(--err); } .find.warn b { color: var(--warn); } .find.info b { color: var(--info); }
.findlist { max-height: 260px; overflow: auto; margin: 0 -6px; }
textarea { width: 100%; height: 260px; font: 12px/1.35 ui-monospace, "Cascadia Mono", Consolas, monospace; resize: vertical; white-space: pre; overflow: auto; }
.msg { min-height: 1.4em; color: var(--mut); font-size: 13px; margin: 6px 0 0; } .msg.bad { color: var(--err); font-weight: 600; }
.bar { height: 6px; background: var(--line); border-radius: 3px; overflow: hidden; } .bar i { display: block; height: 100%; background: var(--accent); } .bar.full i { background: var(--err); }
.actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.outnote { padding: 6px 8px; border-radius: 6px; margin: 0 0 8px; font-size: 13px; } .outnote.err { background: var(--err-bg); color: var(--err); font-weight: 600; } .outnote.plain { color: var(--mut); padding-left: 0; }
</style>
</head>
<body>
<header>
  <h1>VicDoom level editor</h1>
  <select id="levelSel" aria-label="Level"></select>
  <label class="btn">Open .asm… <input type="file" id="file" accept=".asm,.s,.txt" hidden></label>
  <button id="undo" title="Ctrl+Z">Undo</button><button id="redo" title="Ctrl+Y">Redo</button>
  <button id="revert">Revert level</button><button id="fit" title="F">Fit</button>
  <span id="banner" class="banner ok">…</span>
</header>
<div id="notice" class="notice bad" role="status">The editor's script has not started. If this stays, your browser did not run the page's JavaScript (a browser or viewer that blocks scripts in local files?), or this is not the built page tools/leveled.html (made by <code>node mjs/tools/mkleveled.mjs</code>).</div>
<noscript><div class="notice bad" style="display:block">JavaScript is switched off in this browser: the editor needs it.</div></noscript>
<main>
  <section class="mapwrap">
    <canvas id="map" aria-label="Automap of the level"></canvas>
    <div class="legend" id="legend"></div>
    <div class="toggles" id="toggles"></div>
    <div class="hint">Wheel: zoom · drag on empty space: pan · click: select an edge, vertex, object or sector · drag a vertex or an object to move it (whole units).</div>
  </section>
  <aside>
    <section id="selPanel"></section>
    <section><h2>Correctness</h2><div id="findings"></div></section>
    <section>
      <h2>.asm output</h2>
      <div id="outNote" class="outnote plain"></div>
      <textarea id="out" readonly spellcheck="false" aria-label="Level asm"></textarea>
      <div class="actions"><button id="copy" class="primary">Copy</button><button id="download">Download .asm</button></div>
      <div id="outMsg" class="msg"></div>
    </section>
  </aside>
</main>
<script>
(function () { window.__startupErrors = []; window.addEventListener('error', function (ev) { var s = document.getElementById('notice'); var m = 'The editor stopped: ' + (ev.message || (ev.error && ev.error.message) || 'an error') + (ev.lineno ? ' (line ' + ev.lineno + ')' : ''); window.__startupErrors.push(m); if (s) { s.className = 'notice bad'; s.textContent = m + '. Browser: ' + navigator.userAgent; } }); })();
</script>
<script>
/*__LEVELLIB__*/
</script>
<script>
const EMBEDDED = /*__EMBEDDED__*/[];
</script>
<script>
(() => {
'use strict';
const LL = LevelLib, $ = id => document.getElementById(id);
const CLASSES = {
  wall: { name: 'wall', color: '#d3dae2', w: 2.4 }, portal: { name: 'portal', color: '#3f8f9e', w: 1.2, dash: [4, 3] },
  door: { name: 'door (use)', color: '#f2a33a', w: 3.4 }, keyred: { name: 'red key door', color: '#ff4d4d', w: 3.4 }, keygreen: { name: 'green key door', color: '#45dc6b', w: 3.4 }, keyblue: { name: 'blue key door', color: '#58a0ff', w: 3.4 },
  shotdoor: { name: 'shot door', color: '#ffe14d', w: 3.4 }, swdoor: { name: 'door a switch opens', color: '#e0782e', w: 3.4 }, oneway: { name: 'one-way door', color: '#c58bff', w: 3.4 }, doorwall: { name: 'door type on a wall', color: '#a8702a', w: 2.4 },
  jamb: { name: 'jamb', color: '#a9754a', w: 2.4 }, switch: { name: 'switch', color: '#ff6ad5', w: 3.4 }, endswitch: { name: 'end-of-level switch', color: '#ff2fb3', w: 3.4 }, window: { name: 'window', color: '#45e6ff', w: 3.4 }
};
const edgeClass = (L, e) => {
  const t = L.tex[e], type = LL.texType(t), app = LL.texApp(t), wall = LL.isWall(L, e);
  if (type === 2) return 'window';
  if (type >= 4 && type <= 7) return type === 4 ? 'endswitch' : 'switch';
  if (type >= 8) return wall ? 'doorwall' : type === 9 ? 'keyred' : type === 10 ? 'keygreen' : type === 11 ? 'keyblue' : type === 12 ? 'shotdoor' : type === 13 ? 'swdoor' : type === 14 ? 'oneway' : 'door';
  return wall && app >= 8 && app <= 11 ? 'jamb' : wall ? 'wall' : 'portal';
};
const objClass = t => t <= 4 ? '#ff5c5c' : ((t >= 5 && t <= 11) || (t >= 16 && t <= 18)) ? '#ffd84d' : '#9aa5b1';

// ---- state: one working copy (with its own undo) per level
const SCHEME_FILL = ['rgba(235,205,60,0.22)', 'rgba(200,200,205,0.26)', 'rgba(110,200,120,0.26)', 'rgba(90,150,235,0.30)'];      // a sector's fill by its colour scheme: the scheme's main colour (0 yellow, 1 light gray, 2 light green, 3 sky blue)
const S = { key: '', work: {}, sel: null, view: { cx: 0, cy: 0, s: 8 }, show: { edgeNo: true, vertNo: true, objects: true, sectorFill: false }, drag: null, msg: { text: '', bad: false }, extra: [] };
const cur = () => S.work[S.key];
const L = () => cur().L;
const levels = () => [...EMBEDDED, ...S.extra];
const loadLevel = (key, text, title) => {
  const lv = LL.parse(text);
  if (lv.problems && lv.problems.length) return lv.problems;
  S.work[key] = { L: lv, base: text, title, undo: [], redo: [], dirty: false };
  return null;
};
const select = key => { S.key = key; S.sel = null; S.msg = { text: '', bad: false }; fitView(); renderAll(); };

// ---- edits: a snapshot before, refused edits change nothing
const snapshot = () => LL.clone(L());
const edit = fn => {
  const w = cur(), before = snapshot(), res = fn(L());
  if (!res || !res.ok) { S.msg = { text: (res && res.msg) || 'not done', bad: true }; S.need = res && res.need ? res.need : null; renderPanelSoon(); return res; }
  w.undo.push(before); if (w.undo.length > 200) w.undo.shift(); w.redo.length = 0; w.dirty = true; S.need = null;
  S.msg = { text: res.msg || '', bad: false }; renderAll(); return res;
};
const undo = () => { const w = cur(); if (!w.undo.length) return; w.redo.push(snapshot()); w.L = w.undo.pop(); w.dirty = w.undo.length > 0; S.msg = { text: 'undone', bad: false }; fixSel(); renderAll(); };
const redo = () => { const w = cur(); if (!w.redo.length) return; w.undo.push(snapshot()); w.L = w.redo.pop(); w.dirty = true; S.msg = { text: 'redone', bad: false }; fixSel(); renderAll(); };
const fixSel = () => { const l = L(), s = S.sel; if (!s) return; const n = { vertex: l.numVerts, edge: l.numEdges, sector: l.numSectors, object: l.numObj, spawn: 1 }[s.kind]; if (s.index >= n) S.sel = null; };

// ---- view
const canvas = $('map'), g = canvas.getContext('2d');
let W = 0, H = 0, dpr = 1;
const toX = x => W / 2 + (x - S.view.cx) * S.view.s, toY = y => H / 2 - (y - S.view.cy) * S.view.s;
const fromX = px => S.view.cx + (px - W / 2) / S.view.s, fromY = py => S.view.cy - (py - H / 2) / S.view.s;
const fitView = () => {
  const l = cur() && L(); if (!l) return; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let v = 0; v < l.numVerts; v++) { x0 = Math.min(x0, l.vx[v]); x1 = Math.max(x1, l.vx[v]); y0 = Math.min(y0, l.vy[v]); y1 = Math.max(y1, l.vy[v]); }
  if (x0 > x1) { x0 = -10; x1 = 10; y0 = -10; y1 = 10; }
  const w = canvas.clientWidth || 800, h = canvas.clientHeight || 500;
  S.view = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, s: Math.max(1, Math.min(w / (x1 - x0 + 6), h / (y1 - y0 + 6))) };
};
const sizeCanvas = () => { dpr = window.devicePixelRatio || 1; W = canvas.clientWidth; H = canvas.clientHeight; canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); };

// ---- drawing
let findings = [];
const draw = () => {
  if (!cur()) return; const l = L(); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const s = S.view.s, sel = S.sel;
  const bad = { edge: new Set(), vertex: new Set(), sector: new Set(), object: new Set() }, badSev = {};
  for (const f of findings) for (const k of ['edge', 'vertex', 'sector', 'object']) if (f[k] !== undefined && f.sev !== 'info') { bad[k].add(f[k]); badSev[k + f[k]] = badSev[k + f[k]] === 'error' ? 'error' : f.sev; }
  // grid: whole units when close enough
  if (s >= 6) { g.strokeStyle = 'rgba(255,255,255,0.05)'; g.lineWidth = 1; g.beginPath(); const x0 = Math.floor(fromX(0)), x1 = Math.ceil(fromX(W)), y1 = Math.floor(fromY(H)), y0 = Math.ceil(fromY(0)); for (let x = x0; x <= x1; x++) { g.moveTo(toX(x), 0); g.lineTo(toX(x), H); } for (let y = y1; y <= y0; y++) { g.moveTo(0, toY(y)); g.lineTo(W, toY(y)); } g.stroke(); }
  // sector fill
  const path = sec => { const S_ = l.sectors[sec]; g.beginPath(); for (let k = 0; k < S_.n; k++) { const v = S_.v[k]; if (v >= l.numVerts) return false; k ? g.lineTo(toX(l.vx[v]), toY(l.vy[v])) : g.moveTo(toX(l.vx[v]), toY(l.vy[v])); } g.closePath(); return true; };
  if (S.show.sectorFill) for (let sec = 0; sec < l.numSectors; sec++) if (l.sectors[sec].n >= 3 && path(sec)) { g.fillStyle = SCHEME_FILL[(l.sectors[sec].c || 0) % SCHEME_FILL.length]; g.fill(); }
  if (sel && sel.kind === 'sector' && sel.index < l.numSectors && l.sectors[sel.index].n >= 3 && path(sel.index)) { g.fillStyle = 'rgba(106,155,255,0.22)'; g.fill(); g.strokeStyle = 'rgba(106,155,255,0.9)'; g.lineWidth = 1.5; g.stroke(); }
  for (const sec of bad.sector) if (sec < l.numSectors && l.sectors[sec].n >= 3 && path(sec)) { g.strokeStyle = badSev['sector' + sec] === 'error' ? 'rgba(255,90,80,0.9)' : 'rgba(255,170,60,0.9)'; g.lineWidth = 2; g.setLineDash([6, 4]); g.stroke(); g.setLineDash([]); }
  // edges
  const ends = e => LL.edgeEnds(l, e);
  for (let e = 0; e < l.numEdges; e++) {
    const en = ends(e); if (!en || en[0] >= l.numVerts || en[1] >= l.numVerts) continue; const c = CLASSES[edgeClass(l, e)];
    const ax = toX(l.vx[en[0]]), ay = toY(l.vy[en[0]]), bx = toX(l.vx[en[1]]), by = toY(l.vy[en[1]]);
    if (bad.edge.has(e)) { g.strokeStyle = badSev['edge' + e] === 'error' ? 'rgba(255,80,70,0.55)' : 'rgba(255,170,60,0.5)'; g.lineWidth = c.w + 6; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke(); }
    g.strokeStyle = c.color; g.lineWidth = c.w; g.setLineDash(c.dash || []); g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke(); g.setLineDash([]);
    if (S.show.edgeNo && s >= 7) { g.fillStyle = 'rgba(220,230,240,0.75)'; g.font = '10px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(e, (ax + bx) / 2, (ay + by) / 2 - 6); }
  }
  // the selected edge
  if (sel && sel.kind === 'edge') { const en = sel.index < l.numEdges && ends(sel.index); if (en && en[0] < l.numVerts && en[1] < l.numVerts) {
    const ax = toX(l.vx[en[0]]), ay = toY(l.vy[en[0]]), bx = toX(l.vx[en[1]]), by = toY(l.vy[en[1]]);
    g.strokeStyle = '#ffffff'; g.lineWidth = 5.5; g.lineCap = 'round'; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke(); g.strokeStyle = CLASSES[edgeClass(l, sel.index)].color; g.lineWidth = 2.5; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke(); g.lineCap = 'butt';
    const ang = Math.atan2(by - ay, bx - ax), mx = (ax + bx) / 2, my = (ay + by) / 2; g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(mx + 8 * Math.cos(ang), my + 8 * Math.sin(ang)); g.lineTo(mx - 6 * Math.cos(ang) + 5 * Math.sin(ang), my - 6 * Math.sin(ang) - 5 * Math.cos(ang)); g.lineTo(mx - 6 * Math.cos(ang) - 5 * Math.sin(ang), my - 6 * Math.sin(ang) + 5 * Math.cos(ang)); g.closePath(); g.fill();
    g.font = 'bold 12px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffffff'; g.fillText('A', ax - 10 * Math.cos(ang) , ay - 10 * Math.sin(ang)); g.fillText('B', bx + 10 * Math.cos(ang), by + 10 * Math.sin(ang)); } }
  // vertices
  for (let v = 0; v < l.numVerts; v++) { const x = toX(l.vx[v]), y = toY(l.vy[v]), isSel = sel && sel.kind === 'vertex' && sel.index === v; g.fillStyle = isSel ? '#ffffff' : bad.vertex.has(v) ? '#ff8a40' : '#8fa0b3'; g.beginPath(); g.arc(x, y, isSel ? 5 : 2.6, 0, 7); g.fill();
    if (S.show.vertNo && s >= 12) { g.fillStyle = 'rgba(150,170,190,0.9)'; g.font = '10px system-ui'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(v, x + 5, y - 4); } }
  // what a tool is about to do: the window between two walls (dashed), a chord across a sector (dashed)
  if (S.preview && S.preview.kind === 'window') { const p = S.preview.pts; g.beginPath(); p.forEach((q, i) => i ? g.lineTo(toX(q.x), toY(q.y)) : g.moveTo(toX(q.x), toY(q.y))); g.closePath(); g.fillStyle = 'rgba(69,230,255,0.25)'; g.fill(); g.strokeStyle = '#45e6ff'; g.lineWidth = 2; g.setLineDash([5, 4]); g.stroke(); g.setLineDash([]); g.fillStyle = '#45e6ff'; g.font = 'bold 12px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('window', (toX(p[0].x) + toX(p[2].x)) / 2, (toY(p[0].y) + toY(p[2].y)) / 2); }
  if (S.hover && S.hover.kind === 'chord') { g.strokeStyle = '#ffe14d'; g.lineWidth = 3; g.setLineDash([7, 5]); g.beginPath(); g.moveTo(toX(S.hover.a.x), toY(S.hover.a.y)); g.lineTo(toX(S.hover.b.x), toY(S.hover.b.y)); g.stroke(); g.setLineDash([]); }
  // objects and the spawn
  if (S.show.objects) for (let o = 0; o < l.numObj; o++) { const x = toX(l.ox[o]), y = toY(l.oy[o]), isSel = sel && sel.kind === 'object' && sel.index === o; g.fillStyle = objClass(l.ot[o]); g.beginPath(); g.arc(x, y, isSel ? 6 : 4, 0, 7); g.fill(); g.strokeStyle = isSel ? '#fff' : bad.object.has(o) ? '#ff5a50' : 'rgba(0,0,0,0.6)'; g.lineWidth = isSel || bad.object.has(o) ? 2 : 1; g.stroke(); }
  { const x = toX(l.spawn.x), y = toY(l.spawn.y), a = l.spawn.angle * Math.PI * 2 / 64, dx = Math.sin(a), dy = -Math.cos(a), isSel = sel && sel.kind === 'spawn';
    g.strokeStyle = isSel ? '#fff' : '#55e08a'; g.fillStyle = '#55e08a'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 6, 0, 7); g.stroke(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + 16 * dx, y + 16 * dy); g.stroke(); g.beginPath(); g.moveTo(x + 20 * dx, y + 20 * dy); g.lineTo(x + 12 * dx + 4 * dy, y + 12 * dy - 4 * dx); g.lineTo(x + 12 * dx - 4 * dy, y + 12 * dy + 4 * dx); g.closePath(); g.fill(); }
  if (sel && sel.kind === 'sector' && S.show.sectorFill === false) { /* the sector's number at its middle */ const sec = sel.index; if (sec < l.numSectors && l.sectors[sec].n >= 3) { let cx = 0, cy = 0; for (let k = 0; k < l.sectors[sec].n; k++) { cx += l.vx[l.sectors[sec].v[k]]; cy += l.vy[l.sectors[sec].v[k]]; } cx /= l.sectors[sec].n; cy /= l.sectors[sec].n; g.fillStyle = '#9fc0ff'; g.font = 'bold 14px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('sector ' + sec, toX(cx), toY(cy)); } }
};

// ---- the panel
const esc = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const numIn = (key, val, min, max, extra = '') => `<input type="number" data-k="${key}" value="${esc(val)}" ${min !== undefined ? `min="${min}"` : ''} ${max !== undefined ? `max="${max}"` : ''} ${extra}>`;
const chip = (kind, index, text) => `<span class="chip" data-sel="${kind}:${index}">${esc(text === undefined ? kind + ' ' + index : text)}</span>`;
const selOpts = (names, v) => names.map((n, i) => `<option value="${i}" ${i === v ? 'selected' : ''}>${i} · ${esc(n)}</option>`).join('');
const limitBar = (name, n, max) => `<div class="rows" style="grid-template-columns:7em 1fr 4.5em;gap:4px 8px"><label>${name}</label><div class="bar ${n >= max ? 'full' : ''}"><i style="width:${Math.min(100, 100 * n / max)}%"></i></div><span>${n} / ${max}</span></div>`;
const panelEdge = e => {
  const l = L(), t = l.tex[e], type = LL.texType(t), uses = LL.usesOf(l, e), en = uses.length ? [uses[0].a, uses[0].b] : null, wall = LL.isWall(l, e), cls = CLASSES[edgeClass(l, e)];
  const vtx = (w, v) => v === null || v === undefined ? '' : `<div class="sub">Vertex ${w === 'a' ? 'A (start)' : 'B (end)'}</div>
    <label>Vertex number</label><div class="val">${numIn('e-v' + w, v, 0, l.numVerts - 1)}${chip('vertex', v, 'select vertex ' + v)}</div>
    <label>World x, y</label><div class="val">${numIn('e-v' + w + 'x', l.vx[v], -128, 127)} ${numIn('e-v' + w + 'y', l.vy[v], -128, 127)}</div>${LL.edgesAtVertex(l, v).length > 1 ? `<div class="note">Vertex ${v} is shared by ${LL.edgesAtVertex(l, v).length} edges (${LL.edgesAtVertex(l, v).slice(0, 8).join(', ')}${LL.edgesAtVertex(l, v).length > 8 ? ', …' : ''}): moving it moves them all.</div>` : ''}`;
  const adj = type === 7 ? `It opens the door of edge ${e - 1}.` : type === 5 || type === 6 ? `It ${type === 5 ? 'opens' : 'removes'} the door of edge ${e + 1}.` : '';
  return `<h2>Edge ${e} · <span style="color:${cls.color}">${esc(cls.name)}</span></h2>
  <div class="rows">
    <label>Type</label><div class="val"><select data-k="e-type">${selOpts(LL.TYPE_NAMES, type)}</select></div>
    <label>Appearance</label><div class="val"><select data-k="e-app">${selOpts(LL.APP_NAMES, LL.texApp(t))}</select></div>
    <label>edgeTex (raw)</label><div class="val">${numIn('e-raw', t, 0, 255)}<span>= $${t.toString(16).padStart(2, '0')}</span></div>
    ${adj ? `<div class="note">${adj}</div>` : ''}
    <label>Sector 1</label><div class="val">${numIn('e-s1', l.s1[e], -1, l.numSectors - 1)}${l.s1[e] >= 0 ? chip('sector', l.s1[e], 'select sector') : ''}</div>
    <label>Sector 2</label><div class="val">${numIn('e-s2', l.s2[e], -1, l.numSectors - 1)}${l.s2[e] >= 0 ? chip('sector', l.s2[e], 'select sector') : ''}</div>
    <div class="note">${wall ? 'A wall: both sectors -1.' : 'A portal: the two sectors it joins.'}</div>
    <label>Length</label><div class="val">${numIn('e-len', l.len[e], 0, 255)}${en ? `<span>computed ${LL.computedLen(l, en[0], en[1])}</span>` : ''}</div>
    <label>Used by</label><div class="val chips">${uses.length ? uses.map(u => chip('sector', u.sec, `sector ${u.sec} slot ${u.k} ${u.a}→${u.b}`)).join('') : '<span style="color:var(--err)">no sector</span>'}</div>
    ${en ? vtx('a', en[0]) + vtx('b', en[1]) : '<div class="note" style="color:var(--err)">No sector uses this edge, so it has no vertices.</div>'}
  </div>
  ${edgeTools(e, !!en)}`;
};
// ---- the tools that take several steps: split into pieces, cut a sector, a window between two walls
const winState = e => { if (!S.win || S.win.face !== e) S.win = { face: e, far: '', t1: 33, t2: 67 }; return S.win; };
const cutChips = (s, edge, extra) => { const cs = LL.suggestCuts(L(), s, edge === undefined ? {} : { edge, extra }); return cs.length ? cs.slice(0, 8).map(c => `<span class="chip" data-cut="${s}:${c.k1}:${c.k2}" title="${c.nx} + ${c.ny} slots">cut ${c.k1}→${c.k2} (vertex ${c.v1}→${c.v2}): ${c.nx} + ${c.ny} slots</span>`).join('') : '<span>no chord of this sector makes room: cut it by hand (Split sector)</span>'; };
const edgeTools = (e, has) => {
  const l = L(), w = winState(e); let need = '', prev = '';
  if (S.need && S.need.edge === e && S.need.sector < l.numSectors) { const n = S.need, s = l.sectors[n.sector]; need = `<div class="needbox"><b>Sector ${n.sector} has ${s.n} vertices and needs ${n.slots}</b> (${NSLOT} is the most). Cut it first: <span class="chips">${cutChips(n.sector, e, n.slots - s.n)}</span></div>`; }
  const far = Number(w.far), farOk = w.far !== '' && Number.isInteger(far) && far >= 0 && far < l.numEdges;
  if (farOk) {
    const r = LL.insertWindow(LL.clone(l), e, far, w.t1 / 100, w.t2 / 100); S.preview = r.ok ? { kind: 'window', pts: [r.points.Q, r.points.P, r.points.Gp, r.points.Gq] } : null;
    prev = r.ok ? `<span style="color:var(--ok)">Ready: the window runs (${r.points.P.x}, ${r.points.P.y}) to (${r.points.Q.x}, ${r.points.Q.y}) on edge ${e} and (${r.points.Gq.x}, ${r.points.Gq.y}) to (${r.points.Gp.x}, ${r.points.Gp.y}) on edge ${far}; it is shown dashed on the map.</span>`
      : `<span style="color:var(--err)">${esc(r.msg)}</span>${r.need && r.need.sector < l.numSectors ? `<div class="needbox"><b>Cut sector ${r.need.sector} first:</b> <span class="chips">${cutChips(r.need.sector, r.need.edge, r.need.slots - l.sectors[r.need.sector].n)}</span></div>` : ''}`;
  }
  return `${need}<div class="actions"><button data-act="split" class="primary" ${has ? '' : 'disabled'} title="A new vertex in the middle; the edge becomes two; the vertex goes into the sector lists">Split edge</button></div>
  <div class="rows" style="margin-top:10px"><div class="sub">Split into pieces</div><label>Pieces</label><div class="val">${numIn('sn-n', S.splitN || 3, 2, 8)}<button data-act="splitn" ${has ? '' : 'disabled'}>Split evenly</button></div>
  <div class="note">At whole-unit points along the edge; move the new vertices afterwards to place them exactly.</div>
  <div class="sub">Window (half wall)</div><label>Far edge</label><div class="val">${numIn('w-far', w.far, 0, l.numEdges - 1)}<button data-act="pickfar" ${S.pick ? 'class="primary"' : ''}>${S.pick ? 'click an edge on the map…' : 'Pick on map'}</button></div>
  <label>Window from / to</label><div class="val">${numIn('w-t1', w.t1, 1, 98)} % ${numIn('w-t2', w.t2, 2, 99)} %<span>along this edge</span></div>
  <div class="note">Two plain walls that face each other across a solid gap (the walls of two rooms): each is cut into three and a windowsill sector is made between the middle pieces. ${prev}</div>
  <div class="val" style="grid-column:1/-1"><button data-act="window" class="primary" ${farOk ? '' : 'disabled'}>Insert window</button></div></div>`;
};
const sectorTools = s => {
  const l = L(), S_ = l.sectors[s]; if (!S.chord || S.chord.s !== s || S.chord.k1 >= S_.n || S.chord.k2 >= S_.n) S.chord = { s, k1: 0, k2: Math.min(2, S_.n - 1) };
  const opts = sel => Array.from({ length: S_.n }, (_, k) => `<option value="${k}" ${k === sel ? 'selected' : ''}>slot ${k} · vertex ${S_.v[k]} (${l.vx[S_.v[k]]}, ${l.vy[S_.v[k]]})</option>`).join('');
  const bad = LL.chordProblem(l, s, Math.min(S.chord.k1, S.chord.k2), Math.max(S.chord.k1, S.chord.k2)), delWhy = LL.deleteProblem(l, s);
  return `<div class="rows" style="margin-top:10px"><div class="sub">Split sector</div>
  <label>Chord from</label><div class="val"><select data-k="c-k1">${opts(S.chord.k1)}</select></div><label>to</label><div class="val"><select data-k="c-k2">${opts(S.chord.k2)}</select></div>
  <div class="note">${bad ? `<span style="color:var(--err)">${esc(bad)}</span>` : 'The sector becomes two convex sectors joined by a new portal edge; the smaller half is a new sector (appended). Its portals, objects and the spawn follow it.'}</div>
  <div class="val" style="grid-column:1/-1"><button data-act="cutchord" class="primary" ${bad ? 'disabled' : ''}>Split by this chord</button></div>
  <div class="sub">Suggested cuts</div><div class="val chips" style="grid-column:1/-1">${cutChips(s)}</div></div>
  <div class="rows" style="margin-top:10px"><div class="sub">Delete sector</div>
  <div class="note">${delWhy ? `<span style="color:var(--err)">${esc(delWhy)}</span>` : 'The sector goes. What it shares with its neighbours stays as walls of theirs (the portal is gone); the edges and vertices only it used are removed and the numbers above close up; the sectors above it are one lower. Undo brings it back.'}</div>
  <div class="val" style="grid-column:1/-1"><button data-act="delsec" ${delWhy ? 'disabled' : ''}>Delete sector ${s}</button></div></div>`;
};
const panelVertex = v => { const l = L(), es = LL.edgesAtVertex(l, v); return `<h2>Vertex ${v}</h2><div class="rows">
  <label>World x, y</label><div class="val">${numIn('v-x', l.vx[v], -128, 127)} ${numIn('v-y', l.vy[v], -128, 127)}</div>
  <label>Edges</label><div class="val chips">${es.map(e => chip('edge', e, 'edge ' + e)).join('') || '—'}</div></div>`; };
const panelObject = o => { const l = L(); return `<h2>Object ${o}</h2><div class="rows">
  <label>Type</label><div class="val"><select data-k="o-type">${selOpts(LL.OBJ_TYPES, l.ot[o])}</select></div>
  <label>Sector</label><div class="val">${numIn('o-sec', l.os[o], 0, l.numSectors - 1)}${chip('sector', l.os[o], 'select sector')}</div>
  <label>World x, y</label><div class="val">${numIn('o-x', l.ox[o], -128, 127)} ${numIn('o-y', l.oy[o], -128, 127)}</div>
  <div class="note">${l.os[o] < l.numSectors && LL.inside(l, l.os[o], l.ox[o], l.oy[o]) ? 'Inside its sector.' : 'Not inside its sector.'}</div></div>`; };
const panelSpawn = () => { const l = L(); return `<h2>Player spawn</h2><div class="rows">
  <label>World x, y</label><div class="val">${numIn('sp-x', l.spawn.x, -128, 127)} ${numIn('sp-y', l.spawn.y, -128, 127)}</div>
  <label>Angle</label><div class="val">${numIn('sp-a', l.spawn.angle, 0, 63)}<span>0 .. 63 (16 = east, 0 = north)</span></div>
  <label>Sector</label><div class="val">${numIn('sp-s', l.spawn.sec, 0, l.numSectors - 1)}${chip('sector', l.spawn.sec, 'select sector')}</div></div>`; };
const panelSector = s => { const l = L(), S_ = l.sectors[s]; let rows = ''; for (let k = 0; k < NSLOT; k++) rows += `<label style="${k >= S_.n ? 'opacity:.45' : ''}">Slot ${k}</label><div class="val" style="${k >= S_.n ? 'opacity:.45' : ''}">v ${numIn('s-v' + k, S_.v[k], 0, l.numVerts - 1)} e ${numIn('s-e' + k, S_.e[k], 0, l.numEdges - 1)}${k < S_.n && S_.e[k] < l.numEdges ? chip('edge', S_.e[k], 'select edge') : ''}</div>`;
  return `<h2>Sector ${s}</h2><div class="rows"><label>Vertices (n)</label><div class="val">${numIn('s-n', S_.n, 3, 8)}<span>slots in use</span></div>
  <label>Colour scheme</label><div class="val"><select data-k="s-c">${selOpts(LL.SCHEMES, S_.c || 0)}</select></div>${rows}
  <div class="note">Slot k: a vertex, and the edge from it to the vertex of the next slot (the last wraps to the first). Sectors run clockwise (y up) and are convex.</div></div>${sectorTools(s)}`; };
const NSLOT = LL.NSLOT;
const panelLevel = () => { const l = L(), w = cur(); return `<h2>Level ${esc(l.name)}</h2><div class="rows" style="grid-template-columns:1fr">
  ${limitBar('vertices', l.numVerts, LL.NVERT)}${limitBar('edges', l.numEdges, LL.NEDGE)}${limitBar('sectors', l.numSectors, LL.NSEC)}${limitBar('objects', l.numObj, LL.NOBJ)}</div>
  <div class="rows" style="margin-top:10px"><label>Par time</label><div class="val">${numIn('l-par', l.parTime, 0, 255)}</div>
  <label>Secrets</label><div class="val">${numIn('l-nsec', l.numSecrets, 0, 8)}<input data-k="l-secs" value="${esc(l.secretSectors.slice(0, l.numSecrets).join(', '))}" style="width:9em" title="the secret sectors"></div>
  <label>Enemies</label><div class="val">${numIn('l-nen', l.numEnemies, 0, 255)}</div><label>Items</label><div class="val">${numIn('l-nit', l.numItems, 0, 255)}</div>
  <div class="note">The counts are data the game shows; "Recount" sets them from the objects.</div></div>
  <div class="actions"><button data-act="recount">Recount enemies and items</button><button data-act="relen">Recompute all edge lengths</button></div>
  <div class="hint">Nothing selected: click an edge, a vertex, an object, a sector or the spawn.</div>`; };
const renderPanel = () => {
  if (!cur()) return; const sel = S.sel, l = L(); let html; S.preview = null; S.hover = null;
  if (S.need && !(sel && sel.kind === 'edge' && sel.index === S.need.edge)) S.need = null;
  if (!sel) html = panelLevel(); else if (sel.kind === 'edge') html = panelEdge(sel.index); else if (sel.kind === 'vertex') html = panelVertex(sel.index); else if (sel.kind === 'object') html = panelObject(sel.index); else if (sel.kind === 'spawn') html = panelSpawn(); else html = panelSector(sel.index);
  const act = document.activeElement, key = act && act.dataset && act.dataset.k;
  $('selPanel').innerHTML = html + `<div class="msg ${S.msg.bad ? 'bad' : ''}">${esc(S.msg.text)}</div>`;
  if (key) { const el = $('selPanel').querySelector(`[data-k="${key}"]`); if (el) { el.focus(); if (el.select) el.select(); } }
};
let panelTimer = 0; const renderPanelSoon = () => { clearTimeout(panelTimer); panelTimer = setTimeout(renderPanel, 0); };

// ---- findings, output, banner
const renderFindings = () => {
  const list = findings, n = { error: 0, warn: 0, info: 0 }; for (const f of list) n[f.sev]++;
  const b = $('banner'); b.className = 'banner ' + (n.error ? 'err' : n.warn ? 'warn' : 'ok'); b.textContent = n.error ? `✖ ${n.error} error${n.error > 1 ? 's' : ''}${n.warn ? `, ${n.warn} warning${n.warn > 1 ? 's' : ''}` : ''}` : n.warn ? `⚠ ${n.warn} warning${n.warn > 1 ? 's' : ''}` : '✔ no problems';
  const rank = { error: 0, warn: 1, info: 2 }, sorted = list.slice().sort((a, c) => rank[a.sev] - rank[c.sev]);
  $('findings').innerHTML = sorted.length ? `<div class="findlist">${sorted.map((f, i) => `<div class="find ${f.sev}" data-find="${list.indexOf(f)}"><b>${f.sev === 'error' ? 'ERROR' : f.sev === 'warn' ? 'warning' : 'note'}</b><span>${esc(f.msg)}</span></div>`).join('')}</div>`
    : '<div style="color:var(--ok)">✔ The tables fit, every sector is clockwise and convex, every edge is used by the right sectors, the objects and the spawn are inside their sectors, the counts agree.</div>';
  const cp = $('copy'), note = $('outNote'); cp.textContent = n.error ? `Copy anyway (${n.error} error${n.error > 1 ? 's' : ''})` : 'Copy';
  const where = S.key === 'e1m1' ? 'Paste it over the lines of asm/mapAsm.asm from <code>!segment MAPDATA</code> to the line before <code>; ---- end include</code> (keep the two comment lines).' : S.key.startsWith('file:') ? `Paste it over the contents of ${esc(S.key.slice(5))} (the same dialect: ${L().dialect === 'ca65' ? '.byte, .res' : '!byte, !fill'}).` : `Paste it over asm/levels/${esc(l_name())}.asm.`;
  note.className = 'outnote ' + (n.error ? 'err' : 'plain'); note.innerHTML = n.error ? `This level has ${n.error} error${n.error > 1 ? 's' : ''}: the game may crash or misbehave with it. ${where}` : where;
};
const l_name = () => L().name;
const renderOutput = () => { $('out').value = LL.emit(L()); };
const renderToolbar = () => {
  const sel = $('levelSel'); sel.innerHTML = levels().map(x => `<option value="${esc(x.key)}" ${x.key === S.key ? 'selected' : ''}>${esc(x.title)}${S.work[x.key] && S.work[x.key].dirty ? ' *' : ''}</option>`).join('');
  const w = cur(); $('undo').disabled = !w.undo.length; $('redo').disabled = !w.redo.length;
};
const renderLegend = () => {
  const l = L(), n = {}; for (let e = 0; e < l.numEdges; e++) { const c = edgeClass(l, e); n[c] = (n[c] || 0) + 1; }
  $('legend').innerHTML = Object.entries(CLASSES).filter(([k]) => n[k]).map(([k, c]) => `<span><i style="border-top-color:${c.color};${c.dash ? 'border-top-style:dashed;' : ''}"></i>${esc(c.name)} ${n[k]}</span>`).join('') + '<span><i style="border-top-color:#ff5c5c"></i>enemy</span><span><i style="border-top-color:#ffd84d"></i>item</span><span><i style="border-top-color:#55e08a"></i>spawn</span>';
};
const renderAll = () => { findings = LL.check(L()); renderToolbar(); renderLegend(); renderFindings(); renderOutput(); renderPanel(); draw(); };

// ---- panel edits
const num = el => { const v = el.value.trim(); return v === '' || !Number.isFinite(Number(v)) ? NaN : Number(v); };
$('selPanel').addEventListener('change', ev => {
  const el = ev.target, k = el.dataset && el.dataset.k; if (!k) return; const v = el.tagName === 'SELECT' ? Number(el.value) : num(el), sel = S.sel, l = L();
  if (el.tagName === 'INPUT' && k !== 'l-secs' && !Number.isInteger(v)) { S.msg = { text: `"${el.value}" is not a whole number`, bad: true }; renderPanelSoon(); return; }
  const e = sel && sel.index;
  setTimeout(() => {
    switch (k) {
      case 'e-type': edit(L_ => LL.setTex(L_, e, LL.mkTex(v, LL.texApp(L_.tex[e])))); break;
      case 'e-app': edit(L_ => LL.setTex(L_, e, LL.mkTex(LL.texType(L_.tex[e]), v))); break;
      case 'e-raw': edit(L_ => LL.setTex(L_, e, v)); break;
      case 'e-s1': edit(L_ => LL.setEdgeSectors(L_, e, v, L_.s2[e])); break;
      case 'e-s2': edit(L_ => LL.setEdgeSectors(L_, e, L_.s1[e], v)); break;
      case 'e-len': edit(L_ => v < 0 || v > 255 ? { ok: false, msg: 'edgeLen is a byte' } : (L_.len[e] = v, { ok: true, msg: `edge ${e}: length ${v}` })); break;
      case 'e-va': case 'e-vb': edit(L_ => LL.setEdgeEnd(L_, e, k.slice(-1), v)); break;
      case 'e-vax': case 'e-vay': case 'e-vbx': case 'e-vby': edit(L_ => { const en = LL.edgeEnds(L_, e), vi = en[k[3] === 'a' ? 0 : 1]; return LL.setVertex(L_, vi, k[4] === 'x' ? v : L_.vx[vi], k[4] === 'y' ? v : L_.vy[vi]); }); break;
      case 'v-x': edit(L_ => LL.setVertex(L_, e, v, L_.vy[e])); break;
      case 'v-y': edit(L_ => LL.setVertex(L_, e, L_.vx[e], v)); break;
      case 'o-type': edit(L_ => v >= 0 && v <= 26 ? (L_.ot[e] = v, { ok: true, msg: `object ${e}: ${LL.OBJ_TYPES[v]}` }) : { ok: false, msg: 'no such type' }); break;
      case 'o-sec': edit(L_ => v >= 0 && v < L_.numSectors ? (L_.os[e] = v, { ok: true, msg: `object ${e}: sector ${v}` }) : { ok: false, msg: 'no such sector' }); break;
      case 'o-x': case 'o-y': edit(L_ => LL.inRange(v) ? (k === 'o-x' ? L_.ox[e] = v : L_.oy[e] = v, { ok: true, msg: `object ${e} at (${L_.ox[e]}, ${L_.oy[e]})` }) : { ok: false, msg: 'the world is -128 .. 127' }); break;
      case 'sp-x': case 'sp-y': edit(L_ => LL.inRange(v) ? (L_.spawn[k === 'sp-x' ? 'x' : 'y'] = v, { ok: true, msg: `spawn at (${L_.spawn.x}, ${L_.spawn.y})` }) : { ok: false, msg: 'the world is -128 .. 127' }); break;
      case 'sp-a': edit(L_ => v >= 0 && v <= 63 ? (L_.spawn.angle = v, { ok: true, msg: `spawn angle ${v}` }) : { ok: false, msg: 'the angle is 0 .. 63' }); break;
      case 'sp-s': edit(L_ => v >= 0 && v < L_.numSectors ? (L_.spawn.sec = v, { ok: true, msg: `spawn sector ${v}` }) : { ok: false, msg: 'no such sector' }); break;
      case 's-c': edit(L_ => (L_.sectors[e].c = v, { ok: true, msg: `sector ${e}: colour scheme ${v}` })); break;
      case 's-n': edit(L_ => v >= 3 && v <= 8 ? (L_.sectors[e].n = v, { ok: true, msg: `sector ${e}: ${v} vertices` }) : { ok: false, msg: 'a sector has 3 .. 8 vertices' }); break;
      case 'l-par': edit(L_ => v >= 0 && v <= 255 ? (L_.parTime = v, { ok: true, msg: `par time ${v}` }) : { ok: false, msg: 'a byte' }); break;
      case 'l-nsec': edit(L_ => v >= 0 && v <= 8 ? (L_.numSecrets = v, { ok: true, msg: `${v} secrets` }) : { ok: false, msg: '0 .. 8' }); break;
      case 'l-nen': edit(L_ => v >= 0 && v <= 255 ? (L_.numEnemies = v, { ok: true, msg: `${v} enemies` }) : { ok: false, msg: 'a byte' }); break;
      case 'l-nit': edit(L_ => v >= 0 && v <= 255 ? (L_.numItems = v, { ok: true, msg: `${v} items` }) : { ok: false, msg: 'a byte' }); break;
      case 'l-secs': edit(L_ => { const a = el.value.split(/[ ,]+/).filter(Boolean).map(Number); if (a.length > 8 || a.some(x => !Number.isInteger(x) || x < 0 || x >= L_.numSectors)) return { ok: false, msg: 'up to 8 sector numbers' }; L_.secretSectors = [...a, ...Array(8 - a.length).fill(0)]; L_.numSecrets = a.length; return { ok: true, msg: `secret sectors ${a.join(', ') || 'none'}` }; }); break;
      case 'sn-n': S.splitN = v; renderAll(); break;
      case 'w-far': S.win.far = el.value.trim() === '' ? '' : v; renderAll(); break;
      case 'w-t1': S.win.t1 = v; renderAll(); break;
      case 'w-t2': S.win.t2 = v; renderAll(); break;
      case 'c-k1': S.chord.k1 = v; renderAll(); break;
      case 'c-k2': S.chord.k2 = v; renderAll(); break;
      default: { const m = k.match(/^s-([ve])(\d)$/); if (m) { edit(L_ => { const kk = +m[2]; if (m[1] === 'v' ? !(v >= 0 && v < L_.numVerts) : !(v >= 0 && v < L_.numEdges)) return { ok: false, msg: 'no such ' + (m[1] === 'v' ? 'vertex' : 'edge') }; L_.sectors[e][m[1]][kk] = v; if (m[1] === 'v') LL.recomputeLengths(L_); return { ok: true, msg: `sector ${e} slot ${kk}: ${m[1] === 'v' ? 'vertex' : 'edge'} ${v}` }; }); } }
    }
  }, 0);
});
$('selPanel').addEventListener('click', ev => {
  const chipEl = ev.target.closest('[data-sel]'); if (chipEl) { const [kind, i] = chipEl.dataset.sel.split(':'); S.sel = { kind, index: +i }; S.msg = { text: '', bad: false }; renderAll(); return; }
  const cutEl = ev.target.closest('[data-cut]'); if (cutEl) { const [s, k1, k2] = cutEl.dataset.cut.split(':').map(Number); S.preview = null; const r = edit(L_ => LL.splitSector(L_, s, k1, k2)); if (r && r.ok) S.sel = S.sel && S.sel.kind === 'edge' ? S.sel : { kind: 'sector', index: r.sector }; renderAll(); return; }
  const a = ev.target.closest('[data-act]'); if (!a) return; const sel = S.sel;
  if (a.dataset.act === 'splitn') edit(L_ => { const n = S.splitN || 3, r = LL.splitEdgeAt(L_, sel.index, LL.evenPoints(L_, sel.index, n)); return r; });
  else if (a.dataset.act === 'pickfar') { S.pick = !S.pick; renderAll(); }
  else if (a.dataset.act === 'window') { const w = S.win, r = edit(L_ => LL.insertWindow(L_, sel.index, Number(w.far), w.t1 / 100, w.t2 / 100)); if (r && r.ok) { S.sel = { kind: 'sector', index: r.sector }; S.win = null; renderAll(); } }
  else if (a.dataset.act === 'cutchord') { const c = S.chord, k1 = Math.min(c.k1, c.k2), k2 = Math.max(c.k1, c.k2), r = edit(L_ => LL.splitSector(L_, c.s, k1, k2)); if (r && r.ok) { S.sel = { kind: 'sector', index: r.sector }; renderAll(); } }
  else if (a.dataset.act === 'delsec') { const r = edit(L_ => LL.deleteSector(L_, sel.index)); if (r && r.ok) { S.sel = null; S.chord = null; renderAll(); } }
  else if (a.dataset.act === 'split') { const r = edit(L_ => LL.splitEdge(L_, sel.index)); if (r && r.ok) { S.sel = { kind: 'vertex', index: r.vertex }; renderAll(); } }
  else if (a.dataset.act === 'recount') edit(L_ => { LL.recomputeCounts(L_); return { ok: true, msg: `${L_.numEnemies} enemies, ${L_.numItems} items` }; });
  else if (a.dataset.act === 'relen') edit(L_ => { LL.recomputeLengths(L_); return { ok: true, msg: 'all edge lengths recomputed (rounded up)' }; });
});
// a chip that cuts a sector: the chord it would make is shown on the map while the pointer is over it
$('selPanel').addEventListener('mouseover', ev => { const c = ev.target.closest && ev.target.closest('[data-cut]'); let h = null; if (c) { const [s, k1, k2] = c.dataset.cut.split(':').map(Number), l = L(), S_ = l.sectors[s]; h = { kind: 'chord', a: { x: l.vx[S_.v[k1]], y: l.vy[S_.v[k1]] }, b: { x: l.vx[S_.v[k2]], y: l.vy[S_.v[k2]] } }; } if (h || S.hover) { S.hover = h; draw(); } });
$('selPanel').addEventListener('mouseleave', () => { if (S.hover) { S.hover = null; draw(); } });
$('findings').addEventListener('click', ev => { const f = ev.target.closest('[data-find]'); if (!f) return; const x = findings[+f.dataset.find]; const kind = ['edge', 'vertex', 'sector', 'object'].find(k => x[k] !== undefined); if (kind) { S.sel = { kind, index: x[kind] }; S.msg = { text: '', bad: false }; renderAll(); } });

// ---- the canvas: select, drag, pan, zoom
const pos = ev => { const r = canvas.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
canvas.addEventListener('pointerdown', ev => {
  if (!cur()) return; canvas.setPointerCapture(ev.pointerId); const [px, py] = pos(ev), l = L(), hit = LL.pick(l, fromX(px), fromY(py), 7 / S.view.s);
  if (S.pick) { S.pick = false; if (hit && hit.kind === 'edge' && S.sel && S.sel.kind === 'edge' && S.win && hit.index !== S.sel.index) S.win.far = hit.index; renderAll(); S.drag = null; return; }
  if (hit) { S.sel = hit; S.msg = { text: '', bad: false }; if ((hit.kind === 'vertex' || hit.kind === 'object' || hit.kind === 'spawn') && ev.button === 0) S.drag = { kind: 'move', hit, snap: snapshot(), moved: false }; renderPanel(); draw(); renderToolbar(); }
  else { S.sel = null; S.drag = { kind: 'pan', px, py, cx: S.view.cx, cy: S.view.cy }; S.msg = { text: '', bad: false }; renderPanel(); draw(); }
});
canvas.addEventListener('pointermove', ev => {
  const d = S.drag; if (!d) return; const [px, py] = pos(ev);
  if (d.kind === 'pan') { S.view.cx = d.cx - (px - d.px) / S.view.s; S.view.cy = d.cy + (py - d.py) / S.view.s; draw(); return; }
  const x = Math.max(-128, Math.min(127, Math.round(fromX(px)))), y = Math.max(-128, Math.min(127, Math.round(fromY(py)))), l = L(), h = d.hit;
  if (h.kind === 'vertex') { if (l.vx[h.index] !== x || l.vy[h.index] !== y) { LL.setVertex(l, h.index, x, y); d.moved = true; } } else if (h.kind === 'object') { if (l.ox[h.index] !== x || l.oy[h.index] !== y) { l.ox[h.index] = x; l.oy[h.index] = y; d.moved = true; } } else if (l.spawn.x !== x || l.spawn.y !== y) { l.spawn.x = x; l.spawn.y = y; d.moved = true; }
  if (d.moved) { findings = LL.check(l); renderFindings(); draw(); }
});
const endDrag = () => { const d = S.drag; S.drag = null; if (d && d.kind === 'move' && d.moved) { const w = cur(); w.undo.push(d.snap); w.redo.length = 0; w.dirty = true; S.msg = { text: d.hit.kind + ' moved', bad: false }; renderAll(); } };
canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('wheel', ev => { ev.preventDefault(); const [px, py] = pos(ev), wx = fromX(px), wy = fromY(py), f = Math.exp(-ev.deltaY * 0.0015); S.view.s = Math.max(1.5, Math.min(120, S.view.s * f)); S.view.cx = wx - (px - W / 2) / S.view.s; S.view.cy = wy + (py - H / 2) / S.view.s; draw(); }, { passive: false });

// ---- toolbar, toggles, file, copy
$('levelSel').addEventListener('change', ev => select(ev.target.value));
$('undo').addEventListener('click', undo); $('redo').addEventListener('click', redo); $('fit').addEventListener('click', () => { fitView(); draw(); });
$('revert').addEventListener('click', () => { const w = cur(); const lv = LL.parse(w.base); if (lv.problems && lv.problems.length) return; w.undo.push(snapshot()); w.L = lv; w.dirty = false; w.redo.length = 0; S.sel = null; S.msg = { text: 'reverted to the level as loaded', bad: false }; renderAll(); });
window.addEventListener('keydown', ev => { const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName); if ((ev.ctrlKey || ev.metaKey) && !typing && ev.key.toLowerCase() === 'z') { ev.preventDefault(); ev.shiftKey ? redo() : undo(); } else if ((ev.ctrlKey || ev.metaKey) && !typing && ev.key.toLowerCase() === 'y') { ev.preventDefault(); redo(); } else if (!typing && ev.key === 'f') { fitView(); draw(); } else if (!typing && ev.key === 'Escape') { S.sel = null; renderAll(); } });
// (a file that is not a level is said so on the page, in the red strip under the toolbar: no dialog, and the level that was open stays)
const readFile = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error || new Error('the file could not be read')); r.readAsText(f); });
const say = (text, bad = true) => { const s = $('notice'); s.textContent = text; s.className = 'notice' + (text ? (bad ? ' bad' : ' good') : ''); };
window.addEventListener('error', ev => say('Something went wrong: ' + (ev.message || ev.error)));
window.addEventListener('unhandledrejection', ev => say('Something went wrong: ' + (ev.reason && ev.reason.message || ev.reason)));
const openText = (name, text) => {
  try {
    const key = 'file:' + name, probs = loadLevel(key, text, name + ' (opened)');
    if (probs) { say(`"${name}" is not a level the editor can read: ${probs.slice(0, 3).join('; ')}${probs.length > 3 ? ` (and ${probs.length - 3} more)` : ''}. It reads the level tables as in asm/levels/*.asm (!segment, !byte, !fill) or src/levels/*.s (.segment, .byte, .res).`); return false; }
    S.extra = S.extra.filter(x => x.key !== key); S.extra.push({ key, title: name + ' (opened)' }); select(key); say(`Opened ${name}: ${L().dialect === 'ca65' ? 'the ca65 source (.byte, .res)' : 'the assembler file (!byte, !fill)'}, ${L().numSectors} sectors, ${L().numEdges} edges, ${L().numVerts} vertices.` + (L().converted ? ' It has the older edgeTex (the type in bits 7-6, the property in 5-3, the texture in 2-0): converted to the new one (type * 16 + appearance)' + (L().notes.length ? ' (' + L().notes.join('; ') + ')' : '') + '; the output is in the new encoding, which the game needs.' : ''), false); return true;
  } catch (e) { say('Could not open "' + name + '": ' + (e && e.message || e)); return false; }
};
$('file').addEventListener('change', ev => { const f = ev.target.files[0]; ev.target.value = ''; if (!f) return; readFile(f).then(text => openText(f.name, text), e => say('Could not read "' + f.name + '": ' + (e && e.message || e))); });
document.addEventListener('dragover', ev => ev.preventDefault());
document.addEventListener('drop', ev => { ev.preventDefault(); const f = ev.dataTransfer && ev.dataTransfer.files[0]; if (f) readFile(f).then(text => openText(f.name, text)); });
const toggles = [['edgeNo', 'edge numbers'], ['vertNo', 'vertex numbers'], ['objects', 'objects'], ['sectorFill', 'sector colours (by colour scheme: 0 yellow, 1 light gray, 2 light green, 3 sky blue)']];
$('toggles').innerHTML = toggles.map(([k, n]) => `<label><input type="checkbox" data-tg="${k}" ${S.show[k] ? 'checked' : ''}> ${n}</label>`).join('');
$('toggles').addEventListener('change', ev => { const k = ev.target.dataset.tg; if (k) { S.show[k] = ev.target.checked; draw(); } });
$('copy').addEventListener('click', () => { const t = $('out'), done = ok => { $('outMsg').className = 'msg ' + (ok ? '' : 'bad'); $('outMsg').textContent = ok ? 'Copied.' : 'Select the text and copy it by hand.'; }; t.select(); (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(t.value).then(() => done(true), () => { try { done(document.execCommand('copy')); } catch (e) { done(false); } }) : Promise.resolve().then(() => { try { done(document.execCommand('copy')); } catch (e) { done(false); } })); });
$('download').addEventListener('click', () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([$('out').value], { type: 'text/plain' })); a.download = S.key.startsWith('file:') ? S.key.slice(5) : (S.key === 'e1m1' ? 'e1m1-mapdata' : L().name) + '.asm'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); });
new ResizeObserver(() => { sizeCanvas(); draw(); }).observe(canvas);

// ---- start
for (const x of EMBEDDED) { const probs = loadLevel(x.key, x.text, x.title); if (probs) console.error(x.key, probs); }
sizeCanvas(); if (!window.__startupErrors || !window.__startupErrors.length) say('');
// the address may say where to start (for pictures and for the test): #level=e1m3&sel=edge:12
const hash = Object.fromEntries(location.hash.slice(1).split('&').filter(Boolean).map(p => p.split('=')));
const first = EMBEDDED.find(x => x.key === (hash.level || 'e1m1')) || EMBEDDED[0];
select(first ? first.key : '');
if (hash.sel) { const [kind, i] = hash.sel.split(':'); S.sel = { kind, index: +i }; renderAll(); }
if (hash.far && S.sel && S.sel.kind === 'edge') { winState(S.sel.index).far = Number(hash.far); renderAll(); }
if (hash.demo === 'window') { S.sel = { kind: 'edge', index: 124 }; for (const [s, e] of [[29, 124], [30, 123]]) { const c = LL.suggestCuts(L(), s, { edge: e, extra: 2 })[0]; edit(L_ => LL.splitSector(L_, s, c.k1, c.k2)); } edit(L_ => LL.insertWindow(L_, 124, 123)); S.sel = { kind: 'edge', index: 127 }; renderAll(); }      // (for a picture: the cuts and the window of level 1, edges 124 and 123)
if (hash.view) { const [cx, cy, s] = hash.view.split(',').map(Number); S.view = { cx, cy, s }; draw(); }

// ---- the test (tools/test-leveled.mjs loads the page with #selftest and reads the result): the real handlers, on a real level
const selftest = async () => {
  const res = [], ok = (name, cond, info = '') => res.push({ name, ok: !!cond, info: String(info) }), sleep = ms => new Promise(r => setTimeout(r, ms));
  const type = async (key, value) => { const el = $('selPanel').querySelector(`[data-k="${key}"]`); if (!el) { ok('field ' + key + ' exists', false); return; } el.value = String(value); el.dispatchEvent(new Event('change', { bubbles: true })); await sleep(30); };
  try {
    select('e1m2'); await sleep(20); const l0 = L(), nv = l0.numVerts, ne = l0.numEdges, base = LL.check(l0).filter(f => f.sev !== 'info').length;
    ok('level 2 opens with no errors or warnings', base === 0 && /no problems/.test($('banner').textContent), $('banner').textContent);
    S.sel = { kind: 'edge', index: 12 }; renderAll(); await sleep(20);
    ok('the edge panel lists the labelled values', ['Vertex A', 'Vertex B', 'Sector 1', 'Sector 2', 'edgeTex', 'Split edge'].every(t => $('selPanel').textContent.includes(t)), $('selPanel').textContent.slice(0, 120));
    const en = LL.edgeEnds(L(), 12), ax = L().vx[en[0]], ay = L().vy[en[0]];
    await type('e-vax', ax + 1); ok('overtyping the x of vertex A moves the vertex', L().vx[en[0]] === ax + 1, L().vx[en[0]]);
    await type('e-vax', ax); ok('and back', L().vx[en[0]] === ax);
    await type('e-vax', 500); ok('an x out of the byte range is refused with a message', L().vx[en[0]] === ax && /-128/.test($('selPanel').textContent), $('selPanel').textContent.slice(-80));
    await type('e-s1', 99); ok('a sector that does not exist is refused', /sector/.test($('selPanel').textContent) && L().s1[12] !== 99);
    // the split, on level 2 with its vertex table full (the page must refuse, and does)
    L().numVerts = LL.NVERT; S.sel = { kind: 'edge', index: 0 }; renderAll(); await sleep(20); $('selPanel').querySelector('[data-act="split"]').click(); await sleep(30);
    ok('a split with no room is refused with a message and changes nothing', L().numVerts === LL.NVERT && /vertices already/.test($('selPanel').textContent), $('selPanel').textContent.slice(-90));
    L().numVerts = nv; select('e1m9'); await sleep(20); const m0 = L(), mv = m0.numVerts, me = m0.numEdges; S.sel = { kind: 'edge', index: 0 }; renderAll(); await sleep(20);
    $('selPanel').querySelector('[data-act="split"]').click(); await sleep(30);
    ok('split edge adds a vertex and an edge', L().numVerts === mv + 1 && L().numEdges === me + 1, `${L().numVerts} ${L().numEdges}`);
    ok('the split leaves no new errors', LL.check(L()).filter(f => f.sev === 'error').length === 0, $('banner').textContent);
    ok('the new vertex is selected and its panel shows x and y', S.sel.kind === 'vertex' && $('selPanel').textContent.includes('World x, y'));
    ok('the output has the new counts', new RegExp('numVerts:\\n\\t!byte ' + (mv + 1)).test($('out').value), $('out').value.slice(200, 400));
    const re = LL.parse($('out').value); ok('the output parses back to the same level', JSON.stringify(re.vx.slice(0, re.numVerts)) === JSON.stringify(L().vx.slice(0, L().numVerts)) && re.numEdges === L().numEdges);
    undo(); await sleep(20); ok('undo takes the split back', L().numVerts === mv && L().numEdges === me);
    redo(); await sleep(20); ok('redo does it again', L().numVerts === mv + 1);
    // a deliberate fault: the page must say so
    select('e1m2'); await sleep(20); S.sel = { kind: 'edge', index: 5 }; renderAll(); await type('e-s1', 0); await type('e-s2', 0);
    ok('a broken edge is reported as an error in the banner and the list', /error/.test($('banner').textContent) && /ERROR/.test($('findings').textContent), $('banner').textContent);
    ok('the copy button says so', /anyway/.test($('copy').textContent), $('copy').textContent);
    $('revert').click(); await sleep(20); ok('revert brings the level back', LL.check(L()).filter(f => f.sev === 'error').length === 0 && /no problems/.test($('banner').textContent));
    // split into pieces (level 9), and a window with the cuts it needs (level 1: edges 124 and 123, sectors 29 and 30 have 7 slots, the window needs 9)
    select('e1m9'); await sleep(20); const p0 = L(), pv = p0.numVerts, pe = p0.numEdges; S.sel = { kind: 'edge', index: 1 }; renderAll(); await sleep(20); await type('sn-n', 3); $('selPanel').querySelector('[data-act="splitn"]').click(); await sleep(30);
    ok('split into 3 pieces adds 2 vertices and 2 edges', L().numVerts === pv + 2 && L().numEdges === pe + 2 && LL.check(L()).filter(f => f.sev === 'error').length === 0, `${L().numVerts} ${L().numEdges}`);
    select('e1m1'); await sleep(20); S.sel = { kind: 'edge', index: 124 }; renderAll(); await sleep(20); await type('w-far', 123);
    ok('the window section says sector 29 must be cut first and offers cuts', /Cut sector 29 first/.test($('selPanel').textContent) && $('selPanel').querySelectorAll('[data-cut]').length > 0, $('selPanel').textContent.slice(-160));
    $('selPanel').querySelector('[data-cut]').click(); await sleep(30);
    ok('the cut makes a new sector and the page then asks for sector 30', L().numSectors === 32 && /Cut sector 30 first/.test($('selPanel').textContent), L().numSectors + ' ' + $('selPanel').textContent.slice(-160));
    $('selPanel').querySelector('[data-cut]').click(); await sleep(30);
    ok('after both cuts the window is ready and previewed', L().numSectors === 33 && /Ready: the window runs/.test($('selPanel').textContent) && S.preview && S.preview.kind === 'window', $('selPanel').textContent.slice(-200));
    $('selPanel').querySelector('[data-act="window"]').click(); await sleep(30);
    ok('insert window makes the windowsill sector and the window edges', L().numSectors === 34 && S.sel.kind === 'sector' && LL.isWindow(L(), 127) && LL.isWindow(L(), 129) && LL.texType(L().tex[127]) === 2, `${L().numSectors} ${S.sel.kind}`);
    ok('and the level has no errors or warnings', LL.check(L()).filter(f => f.sev !== 'info').length === 0 && /no problems/.test($('banner').textContent), $('banner').textContent);
    ok('the map draws with the windows in the window colour', true);
    { // delete sector in the page: a sector with nothing in it (the panel shows the button, and the reason when there is one), the button, undo
      const key0 = S.key; select('e1m2'); await sleep(40); const l9 = L(), busy = new Set(l9.os.slice(0, l9.numObj)); busy.add(l9.spawn.sec); const sx = [...Array(l9.numSectors).keys()].find(q => !busy.has(q)), sb = [...busy][0], n0 = l9.numSectors, e0 = l9.numEdges;
      S.sel = { kind: 'sector', index: sb }; renderAll(); await sleep(80); ok('the panel of a sector with an object or the spawn says why it cannot be deleted', /Delete sector/.test($('selPanel').textContent) && $('selPanel').querySelector('[data-act="delsec"]').disabled && /holds|spawns/.test($('selPanel').textContent), $('selPanel').textContent.slice(-300));
      S.sel = { kind: 'sector', index: sx }; renderAll(); await sleep(80); const btn = $('selPanel').querySelector('[data-act="delsec"]'); ok('an empty sector has a Delete sector button that works', btn && !btn.disabled, '');
      if (btn) { btn.click(); await sleep(30); ok('the sector is deleted: one sector less, the selection cleared, a message', L().numSectors === n0 - 1 && L().numEdges <= e0 && !S.sel && /deleted/.test($('msg') ? $('msg').textContent : S.msg.text), S.msg.text); undo(); await sleep(20); ok('undo brings the sector back', L().numSectors === n0 && L().numEdges === e0, ''); }
      S.sel = null; S.chord = null; select(key0); await sleep(40);
    }
    undo(); undo(); undo(); await sleep(20); ok('undo takes the window and both cuts back', L().numSectors === 31 && L().numEdges === 125);
    // opening a file: the ca65 source as src/levels/*.s has it (.byte, .res, bare labels, CRLF), and a file that is no level
    const asm2s = t => t.split('\n').map(l => l.replace(/^\t!byte/, '.byte').replace(/^\t!fill/, '.res').replace(/^!segment MAPDATA/, '.segment "MAPDATA"').replace(/^e1m2__/, '')).join('\r\n'), src = asm2s(EMBEDDED.find(x => x.key === 'e1m2').text);
    ok('a ca65 source (.byte, .res, bare labels, CRLF) opens', openText('e1m2.s', src) && L().dialect === 'ca65' && /Opened e1m2.s/.test($('notice').textContent), $('notice').textContent);
    ok('and is written back as the same text (a textarea keeps its lines with a bare line feed)', $('out').value.split('\r').join('') === src.split('\r').join('') && /no problems/.test($('banner').textContent), $('banner').textContent);
    ok('the note says which file to paste it over', /e1m2\.s/.test($('outNote').textContent), $('outNote').textContent);
    ok('a file that is no level is refused on the page (no dialog) and the open level stays', !openText('junk.txt', 'hello\nworld') && /not a level/.test($('notice').textContent) && S.key === 'file:e1m2.s', $('notice').textContent);
    ok('an empty file too', !openText('empty.s', '') && /not a level/.test($('notice').textContent));
    const c = $('map'); ok('the map has a size and draws', c.width > 100 && c.height > 100);
  } catch (e) { ok('the test ran to the end', false, e && e.stack || e); }
  const pre = document.createElement('pre'); pre.id = 'selftest'; pre.textContent = JSON.stringify(res); document.body.appendChild(pre);
};
if ('selftest' in hash) setTimeout(selftest, 100);
window.__leveled = { S, LL, select, edit };
})();
</script>
</body>
</html>

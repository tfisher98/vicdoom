// test-leveled.mjs -- the level editor (tools/leveled.html, tools/leveled/level.cjs):
//   1. every level of the game (asm/levels/e1m2..9.asm and level 1 in asm/mapAsm.asm) parses and is written out again as the same text, and has no error or warning from the checks (they are the rules the game's own levels keep);
//      the test level e1m0 (made by mklevel.mjs, another layout) comes back with the same values;
//   2. each check fires on a level broken on purpose;
//   3. the edits: a vertex moved (the lengths of its edges follow), an edge's end re-pointed, a refused edit changes nothing;
//   4. split edge, on every edge of every level: a vertex in the middle, a new edge at the end, the sectors' slots right, no new error (and, for a middle that is a whole unit, no new warning either), refused only for a reason;
//   5. the page itself: built, loaded in a headless Edge or Chrome with #selftest, which overtypes a field, splits an edge, undoes, makes a fault and reads the banner (skipped if no browser is found).
//   node mjs/tools/test-leveled.mjs
import { readFileSync, existsSync } from 'fs';
import { execFileSync } from 'child_process';
import { createRequire } from 'module';
import { dirname, join } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
const HERE = dirname(fileURLToPath(import.meta.url)), MJS = join(HERE, '..');
const LL = createRequire(import.meta.url)('./leveled/level.cjs');
const { levels } = await import(pathToFileURL(join(HERE, 'mkleveled.mjs')).href);      // (this also builds tools/leveled.html)
let bad = 0; const fail = m => { bad++; console.log('FAIL: ' + m); };
const ok = (c, m) => { if (!c) fail(m); };
const errs = L => LL.check(L).filter(f => f.sev === 'error'), warns = L => LL.check(L).filter(f => f.sev === 'warn');
const P = {}; for (const x of levels) { P[x.key] = LL.parse(x.text); if (P[x.key].problems.length) fail(`${x.key}: ${P[x.key].problems.join('; ')}`); }

// 1. text and rules
for (const x of levels) {
  const L = P[x.key]; if (x.key === 'e1m0') { const back = LL.parse(LL.emit(L)); ok(JSON.stringify(back.vx) === JSON.stringify(L.vx) && JSON.stringify(back.sectors) === JSON.stringify(L.sectors) && JSON.stringify(back.tex) === JSON.stringify(L.tex), 'e1m0 does not come back with the same values'); }
  else ok(LL.emit(L) === x.text, `${x.key}: the text written is not the text read`);
  const e = errs(L), w = warns(L); ok(!e.length && !w.length, `${x.key}: the game's own level has findings: ${[...e, ...w].slice(0, 2).map(f => f.msg).join(' | ')}`);
}
console.log(`levels: ${levels.length} parse, ${levels.length - 1} are written back as the same text, none has an error or a warning`);
// 1b. the original ca65 sources (src/levels/e1m1.s ..): the other dialect (.byte, .res, bare labels, CRLF), the same data as the .asm files
{ const dir = join(MJS, '..', 'src', 'levels'); let n = 0;
  if (existsSync(dir)) for (const k of ['e1m1', 'e1m2', 'e1m3', 'e1m4', 'e1m5', 'e1m6', 'e1m7', 'e1m8', 'e1m9']) {
    const f = join(dir, k + '.s'); if (!existsSync(f)) continue; const txt = readFileSync(f, 'utf8'), L = LL.parse(txt); n++;
    if (L.problems.length) { fail(`${k}.s: ${L.problems.slice(0, 2).join('; ')}`); continue; }
    // the original sources have the older edgeTex: converted on reading; written back, only the edge data comment and the edgeTex bytes differ
    { const out = LL.emit(L), back = LL.parse(out), a = txt.split('\r').join('').split('\n'), b = out.split('\r').join('').split('\n'), d = a.map((l, i) => l === b[i] ? null : [l, b[i]]).filter(Boolean);
      ok(L.dialect === 'ca65' && L.converted && back.dialect === 'ca65' && !back.converted && JSON.stringify(back.tex) === JSON.stringify(L.tex) && a.length === b.length && d.every(([l, m]) => /^; edge data/.test(l) ? /edgeTex = type \* 16/.test(m) : /^\.byte/.test(l) && /^\.byte/.test(m)), `${k}.s: the ca65 source is not written back as the same text but for the edgeTex`); }
    ok(!errs(L).length && !warns(L).length, `${k}.s: findings in the game's own source`);
    const A = P[k]; ok(JSON.stringify([A.vx, A.vy, A.sectors, A.tex, A.s1, A.s2, A.len, A.ox, A.oy, A.ot, A.os, A.spawn, A.numVerts, A.numEdges, A.numSectors]) === JSON.stringify([L.vx, L.vy, L.sectors, L.tex, L.s1, L.s2, L.len, L.ox, L.oy, L.ot, L.os, L.spawn, L.numVerts, L.numEdges, L.numSectors]), `${k}.s: not the same level as asm/${k === 'e1m1' ? 'mapAsm.asm' : 'levels/' + k + '.asm'}`);
  }
  console.log(`src/levels/*.s: ${n} ca65 sources (the older edgeTex, converted on reading) read and written back as the same text but for the edgeTex, the same levels as the .asm`);
  ok(LL.parse('').problems.length > 0 && LL.parse('hello\nworld').problems.length > 0, 'a file that is no level is accepted'); }

// 1c. the older edgeTex: every type of it converts to the new one; a file of the older encoding (the user's own level 1) reads, is converted, has no finding and is written back in the new one
{ const old = LL.clone(P.e1m2); old.converted = undefined; const m = (ty, pr, ix) => ty << 6 | pr << 3 | ix; let w = -1, p = -1; for (let e = 0; e < old.numEdges; e++) { if (LL.isWall(old, e) && w < 0) w = e; if (!LL.isWall(old, e) && p < 0) p = e; }
  const cases = [[w, m(0, 0, 3), LL.mkTex(0, 3)], [p, m(0, 0, 2), LL.mkTex(1, 2)], [p, m(0, 1, 1), LL.mkTex(2, 1)], [p, m(1, 0, 6), LL.mkTex(8, 6)], [p, m(1, 4, 6), LL.mkTex(12, 6)], [p, m(1, 5, 6), LL.mkTex(13, 6)], [p, m(1, 6, 1), LL.mkTex(14, 1)], [w, m(2, 2, 0), LL.mkTex(0, 10)], [p, m(2, 2, 6), LL.mkTex(1, 6)], [w, m(3, 0, 5), LL.mkTex(4, 5)], [w, m(3, 1, 5), LL.mkTex(5, 5)], [w, m(3, 3, 5), LL.mkTex(7, 5)]];
  for (const [e, o, n] of cases) { const X = LL.clone(old); X.tex[e] = o; const r = LL.fromOld(X); ok(X.tex[e] === n && !r.bad.length, `the older edgeTex ${o.toString(16)} on a ${LL.isWall(X, e) ? 'wall' : 'portal'} is ${X.tex[e].toString(16)}, ${n.toString(16)} wanted`); }
  const X = LL.clone(old); X.tex[w] = m(2, 5, 0); ok(LL.fromOld(X).bad.length === 1, 'a jamb column over 3 is refused');
  const uf = join(MJS, 'asm/try-levels/e1m1-mapdata.asm'); if (existsSync(uf)) { const U = LL.parse(readFileSync(uf, 'utf8')); ok(!U.problems.length && U.converted && !errs(U).length && !warns(U).length, `the older file ${uf}: ${U.problems} ${[...errs(U), ...warns(U)].slice(0, 2).map(f => f.msg)}`); const back = LL.parse(LL.emit(U)); ok(!back.converted && JSON.stringify(back.tex) === JSON.stringify(U.tex), 'the converted file is written in the new encoding'); }
  console.log('older edgeTex: every type converts, a file of the older encoding reads and is written in the new one'); }

// 1d. the sectors' colour schemes: written, read back, carried by the cuts of a sector, a scheme the game does not have is a warning; the tables are 160 vertices and 240 edges (the earlier size is padded, a ca65 original is written back in it)
{ const L = LL.clone(P.e1m2); L.sectors[3].c = 2; L.sectors[4].c = 1; const back = LL.parse(LL.emit(L));
  ok(back.sectors[3].c === 2 && back.sectors[4].c === 1 && back.sectors[5].c === 0 && !back.resized, 'the colour schemes are written and read back');
  ok(/secColor:/.test(LL.emit(L)) && LL.NVERT === 160 && LL.NEDGE === 240 && back.vx.length === 160 && back.tex.length === 240, 'the tables are 160 vertices and 240 edges');
  const sp = LL.clone(P.e1m9); sp.sectors[0].c = 2; const sc = LL.suggestCuts(sp, 0, {})[0]; if (sc) { const r = LL.splitSector(sp, 0, sc.k1, sc.k2); ok(r.ok && sp.sectors[r.sector].c === 2 && sp.sectors[0].c === 2, 'both halves of a cut sector keep its colour scheme'); }
  const bad = LL.clone(P.e1m2); bad.sectors[0].c = 4; ok(warns(bad).some(q => /colour scheme 4/.test(q.msg)), 'a colour scheme the game does not have is a warning');
  const sf = join(MJS, '..', 'src', 'levels', 'e1m2.s'); if (existsSync(sf)) { const old = LL.parse(readFileSync(sf, 'utf8')); ok(old.resized && old.vx.length === 160 && old.sectors.every(s => s.c === 0) && LL.emit(old).includes('.res') && !/secColor/.test(LL.emit(old)), 'a ca65 source of the earlier size is padded, and written back in it'); } }

// 1e. delete sector: every sector of the nine levels that holds no object and is not the spawn is deleted from a copy: no error the level did not have, the same polygons (the area of the others), the written file read back the same,
// the edges it shared are walls of the neighbours, the sectors above it are one lower (edges, objects, spawn), and the tables have the counts; a sector with an object or the spawn is refused and nothing changes
{ let done = 0, refused = 0, shared = 0, gone = 0;
  for (const x of levels) { const L0 = P[x.key], base = errs(L0).length, busy = new Set(L0.os.slice(0, L0.numObj)); busy.add(L0.spawn.sec);
    for (let s = 0; s < L0.numSectors; s++) { const L = LL.clone(L0), r = LL.deleteSector(L, s);
      if (busy.has(s)) { refused++; ok(!r.ok && JSON.stringify(L) === JSON.stringify(L0), `${x.key} sector ${s} (an object or the spawn is in it) is refused and nothing changes: ${r.msg}`); continue; }
      ok(r.ok && L.numSectors === L0.numSectors - 1 && L.numEdges === L0.numEdges - r.edgesRemoved && L.numVerts === L0.numVerts - r.vertsRemoved, `${x.key} sector ${s}: the counts`);
      ok(errs(L).length <= base, `${x.key} sector ${s} deleted: ${errs(L).map(q => q.msg).slice(0, 2)}`);
      let area = 0, area0 = 0; for (let q = 0; q < L.numSectors; q++) area += LL.area2(L, q); for (let q = 0; q < L0.numSectors; q++) area0 += LL.area2(L0, q);
      ok(area === area0 - LL.area2(L0, s), `${x.key} sector ${s}: the other sectors are the same polygons`);
      const back = LL.parse(LL.emit(L)); ok(!back.problems.length && JSON.stringify([back.tex, back.s1, back.s2, back.len, back.vx, back.vy, back.sectors.map(q => [q.v.slice(0, q.n), q.e.slice(0, q.n)]), back.os, back.spawn]) === JSON.stringify([L.tex, L.s1, L.s2, L.len, L.vx, L.vy, L.sectors.map(q => [q.v.slice(0, q.n), q.e.slice(0, q.n)]), L.os, L.spawn]), `${x.key} sector ${s}: written and read back`);
      // the sectors above it are one lower: an object of a later sector, the edges' sectors
      ok(L0.os.slice(0, L0.numObj).every((q, o) => L.os[o] === (q > s ? q - 1 : q)) && (L0.spawn.sec > s ? L.spawn.sec === L0.spawn.sec - 1 : L.spawn.sec === L0.spawn.sec), `${x.key} sector ${s}: the objects and the spawn follow the numbers`);
      { const S0 = L0.sectors[s]; for (const e of S0.e.slice(0, S0.n)) { if (LL.usesOf(L0, e).some(u => u.sec !== s)) shared++; } }
      gone += r.edgesRemoved; done++; } }
  console.log(`delete sector: ${done} sectors of the nine levels deleted from copies (${shared} shared edges left as walls, ${gone} edges removed), ${refused} refused (an object or the spawn is in them)`);
  ok(done > 100 && refused > 5 && shared > 100, 'the delete-sector cases are many enough');
  const Lx = LL.clone(P.e1m2); ok(!LL.deleteSector(Lx, 999).ok && !LL.deleteSector(Lx, -1).ok, 'no such sector'); }

// 2. the checks fire
const mk = (k = 'e1m2') => LL.clone(P[k]), has = (L, re, sev) => LL.check(L).some(f => re.test(f.msg) && (!sev || f.sev === sev));
{ const t = (name, mut, re, sev, k) => { const L = mk(k); mut(L); ok(has(L, re, sev), `check: ${name} is not reported (${re})`); };
  t('a vertex out of the byte range', L => { L.vx[3] = 200; }, /outside the signed byte range/, 'error');
  t('a sector with 2 vertices', L => { L.sectors[1].n = 2; }, /has 2 vertices/, 'error');
  t('a sector slot with a vertex that does not exist', L => { L.sectors[1].v[0] = 200; }, /vertex 200 does not exist/, 'error');
  t('an edge with one sector -1', L => { L.s1[0] = -1; }, /one of its two sectors is -1/, 'error');
  t('a wall made a portal: used by one slot', L => { L.s1[1] = 0; L.s2[1] = 1; }, /used by 1 slot/, 'error');
  t('a portal made a wall: used by two slots', L => { L.s1[0] = -1; L.s2[0] = -1; }, /used by 2 slot/, 'error');
  t('a sector not in the edge\'s sectors', L => { L.s1[0] = 5; L.s2[0] = 6; }, /not in its sectors/, 'error');
  t('two vertices in one place (zero length)', L => { const en = LL.edgeEnds(L, 1); L.vx[en[1]] = L.vx[en[0]]; L.vy[en[1]] = L.vy[en[0]]; }, /zero length/, 'error');
  t('a sector counter clockwise', L => { const S = L.sectors[1]; S.v = [...S.v.slice(0, S.n).reverse(), ...S.v.slice(S.n)]; }, /not clockwise/, 'warn');
  t('a sector not convex', L => { const S = L.sectors[1], v = S.v[1]; L.vx[v] += 40; L.vy[v] -= 40; }, /not convex|not clockwise/, 'warn');
  t('an object outside its sector', L => { L.ox[0] = 100; }, /not inside its sector/, 'warn');
  t('an object type that does not exist', L => { L.ot[0] = 40; }, /does not exist/, 'error');
  t('the spawn outside its sector', L => { L.spawn.x = 127; L.spawn.y = 127; }, /spawn .* not inside/, 'warn');
  t('a count that is not the objects\'', L => { L.numEnemies++; }, /numEnemies/, 'warn');
  t('a vertex nothing uses', L => { L.vx[L.numVerts] = 0; L.vy[L.numVerts] = 0; L.numVerts++; }, /used by no sector/, 'warn', 'e1m9');
  t('an edge nothing uses', L => { L.tex[L.numEdges] = 1; L.s1[L.numEdges] = -1; L.s2[L.numEdges] = -1; L.numEdges++; }, /used by no sector/, 'warn', 'e1m9');
  t('a switch whose door is not next', L => { L.tex[0] = LL.mkTex(5, 5); L.tex[1] = LL.mkTex(0, 0); }, /switch edge 0/, 'warn');
  t('a switch whose door is not before', L => { L.tex[1] = LL.mkTex(7, 5); L.tex[0] = LL.mkTex(0, 0); }, /switch edge 1/, 'warn');
  t('a wall typed as a portal', L => { const e = [...Array(L.numEdges).keys()].find(q => LL.isWall(L, q)); L.tex[e] = LL.mkTex(1, 0); }, /type portal but is a wall/, 'warn');
  t('a portal typed as a wall', L => { const e = [...Array(L.numEdges).keys()].find(q => !LL.isWall(L, q)); L.tex[e] = LL.mkTex(0, 0); }, /type wall but joins two sectors/, 'warn');
  t('an appearance not defined yet', L => { L.tex[0] = LL.mkTex(0, 13); }, /not defined yet/, 'warn');
  t('a level that keeps a lit switch', L => { L.tex[0] = LL.mkTex(0, 7); }, /lit switch/, 'warn');
  t('a switch that is not the switch texture', L => { L.tex[0] = LL.mkTex(4, 2); L.s1[0] = -1; L.s2[0] = -1; }, /will not light up/, 'warn');
  t('a type the game does not use', L => { L.tex[0] = LL.mkTex(3, 0); }, /does not use yet/, 'warn');
  t('a count over the table', L => { L.numVerts = 200; }, /over the table size/, 'error');
}
console.log('checks: each fault is reported');

// 3. the edits
{ const L = mk(), e = 12, en = LL.edgeEnds(L, e), a = en[0], before = L.len.slice();
  const r = LL.setVertex(L, a, L.vx[a] + 2, L.vy[a]); ok(r.ok, 'setVertex'); ok(LL.edgesAtVertex(L, a).every(q => L.len[q] === LL.computedLen(L, ...LL.edgeEnds(L, q))), 'the lengths of the edges at a moved vertex follow');
  const snap = JSON.stringify(L); ok(!LL.setVertex(L, a, 300, 0).ok && JSON.stringify(L) === snap, 'a refused setVertex changes something'); ok(!LL.setVertex(L, a, 1.5, 0).ok, 'a fractional coordinate is accepted'); ok(!LL.setVertex(L, 999, 0, 0).ok, 'a vertex that does not exist is accepted');
  const L2 = mk(), u = LL.usesOf(L2, 12), b0 = u[0].b; const other = [...Array(L2.numVerts).keys()].find(v => v !== u[0].a && v !== b0);
  ok(LL.setEdgeEnd(L2, 12, 'b', other).ok, 'setEdgeEnd'); for (const x of LL.usesOf(L2, 12)) ok(x.a === u[0].a && x.b === other || x.a === other && x.b === u[0].a, 'setEdgeEnd: the sectors run the edge to the new vertex in their direction');
  ok(!LL.setTex(L2, 0, 300).ok && LL.setTex(L2, 0, 0x95).ok && LL.texType(L2.tex[0]) === 9 && LL.texApp(L2.tex[0]) === 5, 'setTex');
  ok(!LL.setEdgeSectors(L2, 0, 99, 1).ok, 'a sector that does not exist in setEdgeSectors');
  ok(LL.pick(L2, L2.vx[3], L2.vy[3], 0.5).kind === 'vertex' && LL.pick(L2, -8, -3, 0.3).kind === 'sector', 'pick');
}
console.log('edits: vertex, edge end, texture, sectors, pick');

// 4. split, every edge of every level
let splits = 0, refused = 0, exactNew = 0;
for (const x of levels) {
  const L0 = P[x.key];
  for (let e = 0; e < L0.numEdges; e++) {
    const L = LL.clone(L0), users = LL.usesOf(L, e), en = users.length ? [users[0].a, users[0].b] : null, baseW = warns(L).length, baseE = errs(L).length, r = LL.splitEdge(L, e);
    if (!r.ok) { refused++; ok(/no sector|vertices already|edges already|slot for one more|too short to split/.test(r.msg) && JSON.stringify(L) === JSON.stringify(L0), `${x.key} edge ${e}: refused for no reason or changed something: ${r.msg}`); continue; }
    splits++;
    const m = r.vertex, e2 = r.edge, [a, b] = en, exact = (L0.vx[a] + L0.vx[b]) % 2 === 0 && (L0.vy[a] + L0.vy[b]) % 2 === 0;
    ok(L.numVerts === L0.numVerts + 1 && L.numEdges === L0.numEdges + 1 && m === L0.numVerts && e2 === L0.numEdges, `${x.key} edge ${e}: counts`);
    ok(L.vx[m] === Math.round((L0.vx[a] + L0.vx[b]) / 2) && L.vy[m] === Math.round((L0.vy[a] + L0.vy[b]) / 2), `${x.key} edge ${e}: the vertex is not in the middle`);
    const acts = LL.isDoorT(LL.texType(L0.tex[e])) || LL.isSwitchT(LL.texType(L0.tex[e]));
    ok((acts ? L.tex[e2] === LL.mkTex(LL.plainType(L0, e), LL.texApp(L0.tex[e])) : L.tex[e2] === L0.tex[e]) && L.s1[e2] === L0.s1[e] && L.s2[e2] === L0.s2[e], `${x.key} edge ${e}: the new edge is not like the old (a door or a switch: a plain edge of the same texture)`);
    const after = LL.usesOf(L, e), after2 = LL.usesOf(L, e2);
    ok(after.length === users.length && after2.length === users.length, `${x.key} edge ${e}: the sectors that used it do not all use both halves`);
    for (const u of after) ok(u.a === (users.find(q => q.sec === u.sec).a) ? (u.b === m) : (u.a === m && u.b === users.find(q => q.sec === u.sec).b), `${x.key} edge ${e}: e does not run to the middle vertex`);
    for (const u of after2) { const o = users.find(q => q.sec === u.sec); ok(o.a === a ? (u.a === m && u.b === b) : (u.a === b && u.b === m), `${x.key} edge ${e}: the new edge does not run from the middle vertex to the end, in the sector's direction`); }
    for (const u of users) ok(L.sectors[u.sec].n === L0.sectors[u.sec].n + 1, `${x.key} edge ${e}: sector ${u.sec} has not one vertex more`);
    ok(errs(L).length === baseE, `${x.key} edge ${e}: the split made an error: ${errs(L).map(f => f.msg).join(' | ')}`);
    const windowCase = x.key === 'e1m0' && [3, 7, 12, 13].includes(e);
    if (windowCase) ok(warns(L).length > baseW && /windowsill/.test(warns(L).map(f => f.msg).join(' ')) && /windowsill of 4|now has 5|A window needs/.test(r.msg + warns(L).map(f => f.msg).join(' ')), `${x.key} edge ${e}: splitting a window or its sill did not warn that the windowsill has 5 vertices`);
    else if (exact) { exactNew++; ok(warns(L).length === baseW, `${x.key} edge ${e}: an exact middle made a warning: ${warns(L).map(f => f.msg).join(' | ')}`); }
    ok(L.len[e] === LL.computedLen(L, a, m) && L.len[e2] === LL.computedLen(L, m, b), `${x.key} edge ${e}: the lengths of the halves`);
    // the text is still a level: written, read and checked again
    const again = LL.parse(LL.emit(L)); ok(!again.problems.length && errs(again).length === baseE, `${x.key} edge ${e}: the output of the split level does not read back`);
  }
}
console.log(`split edge: ${splits} edges split (${exactNew} with an exact middle: no new warning), ${refused} refused for a reason (no free slot, a table full, or an edge too short to split)`);
{ let n = 0; for (const x of levels) { const L0 = P[x.key]; for (let e = 0; e < L0.numEdges; e++) { const ty = LL.texType(L0.tex[e]); if (!LL.isDoorT(ty) && !LL.isSwitchT(ty)) continue; const L = LL.clone(L0), r = LL.splitEdge(L, e); if (!r.ok) continue; n++; ok(LL.texType(L.tex[r.edge]) === LL.plainType(L0, e) && LL.texApp(L.tex[r.edge]) === LL.texApp(L0.tex[e]) && L.tex[e] === L0.tex[e] && /plain edge/.test(r.msg), `${x.key} edge ${e}: the half of a door or a switch is not a plain edge of the same texture`); } } ok(n > 0, 'no door or switch was split'); console.log(`split edge: ${n} doors and switches split: the new half is a plain edge, the old keeps its action`); }
// a chain: split the same edge 3 times in a level with room
{ const L = LL.clone(P.e1m9); let e = 0; const before = errs(L).length; let n = 0; for (let i = 0; i < 3; i++) { const r = LL.splitEdge(L, e); if (!r.ok) break; n++; e = r.edge; } ok(n >= 1 && errs(L).length === before, 'a chain of splits'); }

// 4b. split into N pieces, on every edge of every level
{ let done = 0, refused = 0;
  for (const x of levels) { const L0 = P[x.key];
    for (let e = 0; e < L0.numEdges; e++) for (const n of [3, 4]) {
      const L = LL.clone(L0), users = LL.usesOf(L, e), pts = LL.evenPoints(L, e, n), baseE = errs(L).length, r = LL.splitEdgeAt(L, e, pts);
      if (!r.ok) { refused++; ok(/no sector|more do not fit|the most|split points must|whole number/.test(r.msg) && JSON.stringify(L) === JSON.stringify(L0), `${x.key} edge ${e} into ${n}: refused without a reason, or changed something: ${r.msg}`); continue; }
      done++; const a = users[0].a, b = users[0].b;
      ok(L.numVerts === L0.numVerts + n - 1 && L.numEdges === L0.numEdges + n - 1 && r.edges.length === n && r.vertices.length === n - 1, `${x.key} edge ${e} into ${n}: counts`);
      // each sector that used the edge runs the chain of pieces, in its direction, through the new vertices
      for (const u of users) { const S = L.sectors[u.sec], fwd = u.a === a, chain = fwd ? r.edges : r.edges.slice().reverse(), vs = fwd ? [a, ...r.vertices, b] : [b, ...r.vertices.slice().reverse(), a]; let at = S.e.indexOf(chain[0]); ok(at >= 0 && chain.every((c, i) => S.e[(at + i) % S.n] === c) && vs.slice(0, -1).every((v, i) => S.v[(at + i) % S.n] === v) && S.n === L0.sectors[u.sec].n + n - 1, `${x.key} edge ${e} into ${n}: sector ${u.sec} does not run the pieces in its direction`); }
      ok(errs(L).length === baseE, `${x.key} edge ${e} into ${n}: made an error: ${errs(L).map(f => f.msg).slice(0, 1)}`);
      const back = LL.parse(LL.emit(L)); ok(!back.problems.length && errs(back).length === baseE, `${x.key} edge ${e} into ${n}: does not read back`);
    } }
  console.log(`split into 3 and 4 pieces: ${done} splits, ${refused} refused for a reason`); }

// 4c. split a sector by a chord: every sector of every level, every chord that is a fair cut (the first 8 of them)
{ let done = 0, refused = 0, moved = 0;
  for (const x of levels) { const L0 = P[x.key];
    for (let s = 0; s < L0.numSectors; s++) { const cuts = LL.suggestCuts(L0, s).slice(0, 8);
      for (const c of cuts) {
        const L = LL.clone(L0), baseW = warns(L).length, baseE = errs(L).length, n0 = L.sectors[s].n, inside0 = L.os.slice(0, L.numObj).filter(q => q === s).length, r = LL.splitSector(L, s, c.k1, c.k2);
        if (!r.ok) { refused++; ok(/sectors already|edges already/.test(r.msg) && JSON.stringify(L) === JSON.stringify(L0), `${x.key} sector ${s}: a suggested chord was refused: ${r.msg}`); continue; }
        done++; const N = r.sector, A = L.sectors[s], B = L.sectors[N];
        ok(N === L0.numSectors && L.numSectors === L0.numSectors + 1 && L.numEdges === L0.numEdges + 1, `${x.key} sector ${s}: counts`);
        ok(A.n + B.n === n0 + 2 && A.n >= 3 && B.n >= 3, `${x.key} sector ${s}: the halves have ${A.n} and ${B.n} slots, the sector had ${n0}`);
        ok(LL.usesOf(L, r.edge).length === 2 && L.s1[r.edge] === s && L.s2[r.edge] === N && L.tex[r.edge] === LL.mkTex(1, 0), `${x.key} sector ${s}: the chord edge is not a portal between the halves`);
        ok(L.os.slice(0, L.numObj).filter(q => q === s || q === N).length === inside0, `${x.key} sector ${s}: an object was lost`); moved += L.os.slice(0, L.numObj).filter(q => q === N).length;
        ok(errs(L).length === baseE && (x.key === 'e1m0' && s === 2 ? warns(L).some(f => /windowsill/.test(f.msg)) : warns(L).length === baseW), `${x.key} sector ${s} chord ${c.k1}-${c.k2}: the cut made a finding (cutting a windowsill must warn that it no longer has 4 vertices, nothing else may): ${[...errs(L), ...warns(L)].map(f => f.msg).slice(0, 1)}`);
        const back = LL.parse(LL.emit(L)); ok(!back.problems.length && errs(back).length === baseE, `${x.key} sector ${s}: does not read back`);
      } } }
  console.log(`split sector: ${done} chords on the sectors of the nine levels, each gives two clockwise convex sectors, no finding, ${moved} objects moved with the halves, ${refused} refused`);
  ok(LL.splitSector(LL.clone(P.e1m2), 0, 0, 1).ok === false && LL.splitSector(LL.clone(P.e1m2), 99, 0, 2).ok === false, 'a chord between neighbours or in no sector is accepted'); }

// 4d. a window between two walls that face each other: every such pair the levels have (walls that run in opposite directions, at most 10 units apart, overlapping); refused only for a reason; and the user's case: level 1, edges 124 and 123
{ let tried = 0, made = 0, cut = 0; const reasons = {};
  for (const x of levels) { const L0 = P[x.key], walls = []; for (let e = 0; e < L0.numEdges; e++) { const u = LL.usesOf(L0, e); if (u.length === 1 && LL.isWall(L0, e) && LL.texType(L0.tex[e]) === 0 && LL.texApp(L0.tex[e]) <= 6) walls.push({ e, ...u[0], len: LL.computedLen(L0, u[0].a, u[0].b) }); }
    for (const f of walls) for (const g of walls) { if (f.e >= g.e || f.sec === g.sec) continue;
      const fx = L0.vx[f.b] - L0.vx[f.a], fy = L0.vy[f.b] - L0.vy[f.a], gx = L0.vx[g.b] - L0.vx[g.a], gy = L0.vy[g.b] - L0.vy[g.a]; if (fx * gx + fy * gy >= 0 || Math.abs(fx * gy - fy * gx) > 0) continue;      // exactly antiparallel
      const d = Math.abs((L0.vx[g.a] - L0.vx[f.a]) * fy - (L0.vy[g.a] - L0.vy[f.a]) * fx) / Math.hypot(fx, fy); if (d === 0 || d > 10) continue;
      tried++; const snap = JSON.stringify(L0); let L = LL.clone(L0), baseE = errs(L).length, baseW = warns(L).length, r = LL.insertWindow(L, f.e, g.e);
      if (!r.ok && r.need) { const c = LL.suggestCuts(L, r.need.sector, { edge: r.need.edge, extra: r.need.slots - L.sectors[r.need.sector].n })[0]; if (c && LL.splitSector(L, r.need.sector, c.k1, c.k2).ok) { cut++; r = LL.insertWindow(L, f.e, g.e); if (!r.ok && r.need) { const c2 = LL.suggestCuts(L, r.need.sector, { edge: r.need.edge, extra: r.need.slots - L.sectors[r.need.sector].n })[0]; if (c2 && LL.splitSector(L, r.need.sector, c2.k1, c2.k2).ok) { cut++; r = LL.insertWindow(L, f.e, g.e); } } } }
      if (!r.ok) { const k = r.msg.replace(/\d+/g, 'N').slice(0, 60); reasons[k] = (reasons[k] || 0) + 1; ok(/Split the sector|does not fit|cross|lies inside|quadrilateral|tables have no room|perpendiculars/.test(r.msg), `${x.key} walls ${f.e}/${g.e}: refused without a known reason: ${r.msg}`); const L2 = LL.clone(L0); LL.insertWindow(L2, f.e, g.e); ok(JSON.stringify(L2) === snap, `${x.key} walls ${f.e}/${g.e}: a refused window changed the level`); continue; }
      made++; const S = L.sectors[r.sector];
      ok(S.n === 4 && LL.area2(L, r.sector) < 0 && LL.isWindow(L, r.edges.faceMid) && LL.isWindow(L, r.edges.farMid) && L.tex[r.edges.faceMid] === LL.mkTex(2, LL.texApp(L.tex[f.e])) && L.s1[r.edges.faceMid] === LL.usesOf(L, f.e)[0].sec && L.s2[r.edges.faceMid] === r.sector && L.s1[r.edges.farMid] === LL.usesOf(L, g.e)[0].sec && L.s2[r.edges.farMid] === r.sector, `${x.key} walls ${f.e}/${g.e}: the window edges are not as in e1m0`);
      ok(errs(L).length === baseE && warns(L).length === baseW, `${x.key} walls ${f.e}/${g.e}: the window made a finding: ${[...errs(L), ...warns(L)].map(q => q.msg).slice(0, 1)}`);
      const back = LL.parse(LL.emit(L)); ok(!back.problems.length && errs(back).length === baseE, `${x.key} walls ${f.e}/${g.e}: does not read back`);
    } }
  console.log(`window: ${tried} pairs of facing walls in the nine levels, ${made} windows made (${cut} sector cuts to make room), the rest refused for a reason: ${JSON.stringify(reasons)}`);
  ok(made > 0, 'no window was made at all');
  // level 1, edges 124 (sector 29, x = -6) and 123 (sector 30, x = -3): the sectors have 7 slots, the window needs 9 in each: refused, cut, made
  const L = LL.clone(P.e1m1), base = LL.check(L).filter(f => f.sev !== 'info').length, first = LL.insertWindow(L, 124, 123);
  ok(!first.ok && first.need && first.need.sector === 29 && first.need.slots === 9, 'level 1: the window on 124/123 should ask sector 29 to be cut first: ' + first.msg);
  const c29 = LL.suggestCuts(L, 29, { edge: 124, extra: 2 })[0], c30 = LL.suggestCuts(L, 30, { edge: 123, extra: 2 })[0]; ok(c29 && c30, 'level 1: no cut suggested');
  ok(LL.splitSector(L, 29, c29.k1, c29.k2).ok && LL.splitSector(L, 30, c30.k1, c30.k2).ok, 'level 1: the cuts'); const w = LL.insertWindow(L, 124, 123);
  ok(w.ok && L.numSectors === 34 && LL.check(L).filter(f => f.sev !== 'info').length === base && L.sectors[29].n <= 7 && L.sectors[30].n <= 7, 'level 1: the window on 124/123 after the cuts: ' + w.msg);
  ok(w.ok && JSON.stringify(w.points) === JSON.stringify({ P: { x: -6, y: 7 }, Q: { x: -6, y: 0 }, Gp: { x: -3, y: 7 }, Gq: { x: -3, y: 0 } }), 'level 1: the window points: ' + JSON.stringify(w.points));
  console.log('window: level 1, edges 124 and 123: refused (sectors 29 and 30 need cutting), cut, made: ' + (w.ok ? w.msg : 'FAILED')); }

// 5. the page in a browser
const browsers = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(existsSync);
if (!browsers.length) console.log('page: SKIPPED (no Edge or Chrome found)');
else {
  let dom = ''; try { dom = execFileSync(browsers[0], ['--headless=new', '--disable-gpu', '--virtual-time-budget=6000', '--dump-dom', pathToFileURL(join(HERE, 'leveled.html')).href + '#selftest'], { encoding: 'utf8', timeout: 60000, maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { dom = String(e.stdout ?? ''); }
  const m = dom.match(/<pre id="selftest">([\s\S]*?)<\/pre>/);
  if (!m) fail('page: no result from the self test (the page did not run: ' + dom.length + ' bytes of DOM)');
  else { const res = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')); for (const r of res) if (!r.ok) fail(`page: ${r.name} ${r.info}`); console.log(`page: ${res.filter(r => r.ok).length} of ${res.length} checks of the real page pass (${browsers[0].includes('msedge') ? 'Edge' : 'Chrome'})`); }
}
console.log(bad ? `FAIL: ${bad} problem(s)` : 'PASS: the level editor');
process.exit(bad ? 1 : 0);

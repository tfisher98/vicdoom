// level.cjs -- the level tables of mjs/asm/levels/e1mN.asm as a model: parse(asmText) -> level, emit(level) -> asmText, check(level) -> findings, splitEdge(level, e) -> what it did. Used by the level editor page
// (tools/leveled.html, made by tools/mkleveled.mjs: this file is inlined into it) and by tools/test-leveled.mjs (node): no DOM here, no imports.
//
// THE FORMAT (the game's, see mapAsm.asm): every level is the same tables, in the segment MAPDATA, with the level's name as the label prefix (e1m2__vertX):
//   secVerts, secEdges  64 sectors x 8 slots: slot k of a sector holds a vertex number and the number of the edge that goes from it to the vertex of the slot k + 1 (the last slot wraps to the first). Slots beyond
//                       the sector's number of vertices (secNumVerts) are not used, and in some levels hold junk: it is kept as it is.
//   summary             numVerts numEdges numSectors numObj, the player's spawn (x y angle sector), numEnemies numItems numSecrets parTime, secretSectors (8)
//   secNumVerts (64), secColor (64: the colour scheme of the sector, 0-3, see SCHEMES), objXhi objYhi objType objSec (48), vertX vertY (160), edgeTex edgeSec1 edgeSec2 edgeLen (240)
// (A file of the earlier size, 140 vertices and 200 edges, and none of secColor, is read as it is: the tables are padded, the colour is 0, L.resized is set. The original ca65 sources are written back in the earlier size.)
// An EDGE has no vertex numbers of its own: its ends are those of the slots of the sectors that use it (a wall: one sector, a portal: two, running it in opposite directions). A wall lists no sectors (edgeSec1 = edgeSec2 = -1),
// a portal its two. edgeTex: the high nibble the type (0 wall, 1 portal, 2 window (half wall), 4-7 the four switches, 8-15 the doors: 0 use, 1-3 the keys, 4 shot, 5 a switch opens it, 6 one way), the low nibble the appearance (0-6 the
// textures, 7 the lit switch, 8-11 the jamb columns 0-3, 12-15 not used yet). Files written before this encoding (the type in bits 7-6, the property in 5-3, the texture in 2-0) have no 'edgeTex = type * 16 + appearance' in their edge data comment: parse converts them (L.converted, L.notes). Coordinates are signed bytes (world units). edgeLen is the length, rounded.
const LevelLib = (() => {
  const NSEC = 64, NSLOT = 8, NVERT = 160, NEDGE = 240, NOBJ = 48, OLD_NVERT = 140, OLD_NEDGE = 200;
  const SCHEMES = ['0: black, blue, yellow', '1: black, blue, light gray', '2: dark gray, green, light green, with the skybox', '3: black, blue, yellow, with the skybox (mountains over the ceiling)'];      // the game's colour schemes (asm/charhalf.asm cqSchemes): the global colours of the view
  const SIGNED = new Set(['vertX', 'vertY', 'objXhi', 'objYhi', 'playerSpawnX', 'playerSpawnY', 'edgeSec1', 'edgeSec2']);
  const TYPE_NAMES = ['wall', 'portal', 'window (half wall)', '(not used yet: 3)', 'switch: ends the level', 'switch: opens the door of the next edge', 'switch: removes the door of the next edge', 'switch: opens the door of the edge before',
    'door: opens by use', 'door: needs the red keycard', 'door: needs the green keycard', 'door: needs the blue keycard', 'door: opens when shot', 'door: a switch opens it', 'door: one way, from the higher sector', '(not used yet: 15)'];
  const APP_NAMES = ['texture 0', 'texture 1', 'texture 2 (techwall)', 'texture 3', 'texture 4', 'texture 5 (switch)', 'texture 6 (door)', 'lit switch (the game sets it)', 'jamb, column 0', 'jamb, column 1', 'jamb, column 2', 'jamb, column 3',
    '(not used yet: 12)', '(not used yet: 13)', '(not used yet: 14)', '(not used yet: 15)'];
  const MARK = 'edgeTex = type * 16 + appearance';
  const OBJ_TYPES = ['possessed', 'imp', 'demon', 'cacodemon', 'baron', 'green armor', 'blue armor', 'bullets', 'medkit', 'red keycard', 'green keycard', 'blue keycard', 'barrel', 'pillar', 'skullpile', 'acid', 'chainsaw', 'shotgun', 'chaingun', 'possessed corpse', 'possessed corpse with ammo', 'imp corpse', 'demon corpse', 'cacodemon corpse', 'baron corpse', 'imp shot', 'exploding barrel'];
  const ENEMY_MAX = 4;      // types 0..4 act (the count numEnemies), the items are 5..11 and 16..18 (numItems)
  const isItem = t => (t >= 5 && t <= 11) || (t >= 16 && t <= 18);
  const s8 = v => (v << 24) >> 24, u8 = v => v & 255;
  const z = n => Array(n).fill(0);

  const texType = t => (t >> 4) & 15, texApp = t => t & 15;
  const mkTex = (type, app) => ((type & 15) << 4) | (app & 15);
  const isDoorT = ty => ty >= 8, isSwitchT = ty => ty >= 4 && ty <= 7, WINDOW_T = 2;
  // the type of a plain edge follows its sectors: a wall has none, a portal two
  const plainType = (L, e) => L.s1[e] < 0 && L.s2[e] < 0 ? 0 : 1;
  // the encoding before this one -> this one: the normal type by the sectors (or the window: property 1), the door (type 1) by its property, the jamb (type 2) of a wall by its column (a jamb of a portal was a plain portal: the renderer never looked at it), the switch (type 3) by its property
  const fromOld = L => {
    const notes = [], bad = [];
    for (let e = 0; e < L.numEdges; e++) {
      const b = L.tex[e], ty = (b >> 6) & 3, pr = (b >> 3) & 7, ix = b & 7, wall = L.s1[e] < 0 && L.s2[e] < 0; let n = b;
      if (ty === 0) n = pr === 1 ? mkTex(WINDOW_T, ix) : mkTex(wall ? 0 : 1, ix);
      else if (ty === 1) n = mkTex(8 + pr, ix);
      else if (ty === 2) { if (wall) { if (pr > 3) bad.push(`edge ${e}: the jamb column ${pr} is not one of the 4 jamb appearances (columns 0-3)`); n = mkTex(0, 8 + (pr & 3)); } else { n = mkTex(1, ix); notes.push(`edge ${e}: a jamb on a portal (the game drew it as an open portal) is a plain portal now`); } }
      else { if (pr > 3) bad.push(`edge ${e}: the switch property ${pr} is not one of the 4 switches`); n = mkTex(4 + (pr & 3), ix); }
      if (ty === 0 && pr > 1) notes.push(`edge ${e}: the normal edge's property ${pr} (not used) is dropped`);
      L.tex[e] = n;
    }
    for (let e = L.numEdges; e < NEDGE; e++) L.tex[e] = 0;
    return { notes, bad };
  };

  // ---- parse
  const TABLES = ['secVerts', 'secEdges', 'numVerts', 'numEdges', 'numSectors', 'numObj', 'playerSpawnX', 'playerSpawnY', 'playerSpawnAngle', 'playerSpawnSector', 'numEnemies', 'numItems', 'numSecrets', 'parTime', 'secretSectors',
    'secNumVerts', 'secColor', 'objXhi', 'objYhi', 'objType', 'objSec', 'vertX', 'vertY', 'edgeTex', 'edgeSec1', 'edgeSec2', 'edgeLen'];
  const SIZES = { secVerts: NSEC * NSLOT, secEdges: NSEC * NSLOT, numVerts: 1, numEdges: 1, numSectors: 1, numObj: 1, playerSpawnX: 1, playerSpawnY: 1, playerSpawnAngle: 1, playerSpawnSector: 1, numEnemies: 1, numItems: 1, numSecrets: 1, parTime: 1,
    secretSectors: 8, secNumVerts: NSEC, secColor: NSEC, objXhi: NOBJ, objYhi: NOBJ, objType: NOBJ, objSec: NOBJ, vertX: NVERT, vertY: NVERT, edgeTex: NEDGE, edgeSec1: NEDGE, edgeSec2: NEDGE, edgeLen: NEDGE };
  // two dialects of the same file: the assembler's (asm/levels/*.asm: !segment, !byte, !fill) and the original ca65 source (src/levels/*.s: .segment, .byte, .res, bare labels); the line ends are kept too
  const num = s => { s = s.trim(); return /^\$/.test(s) ? parseInt(s.slice(1), 16) : /^0x/i.test(s) ? parseInt(s, 16) : parseInt(s, 10); };
  const parse = text0 => {
    const eol = text0.includes('\r\n') ? '\r\n' : '\n', text = text0.split('\r').join(''), dialect = /^\.segment\b/m.test(text) ? 'ca65' : 'asm';
    const lines = text.split('\n'); let name = null, cur = null, inData = false; const raw = {}, labels = {}, header = [], problems = [];
    for (const l0 of lines) {
      const l = l0.replace(/;.*$/, '').trim(), m = l.match(/^(?:(\w+?)__)?(\w+):$/);
      if (!inData && (l0.startsWith('!segment') || l0.startsWith('.segment'))) { inData = true; continue; }
      if (!inData) { header.push(l0); continue; }
      if (m) { if (m[1] && name === null) name = m[1]; cur = m[2]; raw[cur] = []; labels[cur] = l.slice(0, -1); continue; }
      if (!cur || !l) continue;
      const b = l.match(/^[!.]byte\s+(.*)$/), f = l.match(/^(?:!fill|\.res)\s+(\d+)\s*(?:,\s*(-?\$?\w+))?/);
      if (b) for (const v of b[1].split(',')) raw[cur].push(u8(num(v)));
      else if (f) for (let i = 0; i < +f[1]; i++) raw[cur].push(u8(f[2] === undefined ? 0 : num(f[2])));
      else if (!/^[!.]segment/.test(l)) problems.push('a line of the level file is not understood: ' + l0.trim());
    }
    if (!labels.secColor && labels.secVerts) labels.secColor = labels.secVerts.replace(/secVerts$/, 'secColor');      // (a file of the earlier layout has none: named as its secVerts is, with or without the level's prefix)
    if (!inData) problems.push('this is not a level file: it has no !segment (or .segment) line');
    for (const k of Object.keys(raw)) if (raw[k].some(Number.isNaN)) problems.push(`the table ${k} has a value that is not a number`);
    // the earlier size (140 vertices, 200 edges, no secColor) is padded to this one
    let resized = false; const pad = (k, n) => { if (raw[k] && raw[k].length === n) { while (raw[k].length < SIZES[k]) raw[k].push(0); resized = true; } };
    pad('vertX', OLD_NVERT); pad('vertY', OLD_NVERT); for (const k of ['edgeTex', 'edgeSec1', 'edgeSec2', 'edgeLen']) pad(k, OLD_NEDGE); if (!raw.secColor) { raw.secColor = z(NSEC); resized = true; }
    for (const t of TABLES) { if (!raw[t]) problems.push(`the table ${t} is missing`); else if (raw[t].length !== SIZES[t]) problems.push(`the table ${t} has ${raw[t].length} bytes, ${SIZES[t]} expected`); }
    if (problems.length) return { problems };
    const sv = raw.secVerts, se = raw.secEdges;
    const L = { name: name !== null ? name : 'e1m1', resized, headerLines: header, tail: (text.match(/\n*$/)[0].length), labels, dialect, eol, problems,
      sectors: Array.from({ length: NSEC }, (_, i) => ({ v: sv.slice(i * NSLOT, i * NSLOT + NSLOT), e: se.slice(i * NSLOT, i * NSLOT + NSLOT), n: raw.secNumVerts[i], c: raw.secColor[i] })),
      vx: raw.vertX.map(s8), vy: raw.vertY.map(s8),
      ox: raw.objXhi.map(s8), oy: raw.objYhi.map(s8), ot: raw.objType.slice(), os: raw.objSec.slice(),
      tex: raw.edgeTex.slice(), s1: raw.edgeSec1.map(s8), s2: raw.edgeSec2.map(s8), len: raw.edgeLen.slice(),
      numVerts: raw.numVerts[0], numEdges: raw.numEdges[0], numSectors: raw.numSectors[0], numObj: raw.numObj[0],
      spawn: { x: s8(raw.playerSpawnX[0]), y: s8(raw.playerSpawnY[0]), angle: raw.playerSpawnAngle[0], sec: raw.playerSpawnSector[0] },
      numEnemies: raw.numEnemies[0], numItems: raw.numItems[0], numSecrets: raw.numSecrets[0], parTime: raw.parTime[0], secretSectors: raw.secretSectors.slice() };
    if (!text.includes(MARK)) { const r = fromOld(L); L.converted = true; L.notes = r.notes; if (r.bad.length) return { problems: r.bad }; }
    return L;
  };

  // ---- emit: the layout of the files of the game (16 values a line, the trailing zeros as a !fill), so that an unchanged level comes out as it went in
  const emit = L => {
    const out = [], lab = t => (L.labels && L.labels[t]) || (L.name + '__' + t), ca = L.dialect === 'ca65', B = ca ? '.byte' : '!byte', ind = ca ? '' : '\t';
    // the entries in use (their count, times the width for the sector tables), 16 to a line, then the rest of the table as one !fill: how the game's own files are laid out
    const table = (label, a, signed, used = a.length, cap = a.length) => {
      a = a.slice(0, cap); out.push(`${lab(label)}:`); used = Math.min(used, a.length);
      for (let i = 0; i < used; i += 16) out.push(`${ind}${B} ` + a.slice(i, Math.min(used, i + 16)).map(v => signed ? s8(v) : u8(v)).join(', '));
      if (used < a.length) out.push(ca ? `.res ${a.length - used}, 0` : `\t!fill ${a.length - used}, 0`);
    };
    const one = (label, v, signed) => { out.push(`${lab(label)}:`); out.push(`${ind}${B} ${signed ? s8(v) : u8(v)}`); };
    out.push(...(L.headerLines || []));
    out.push(ca ? '.segment "MAPDATA"' : '!segment MAPDATA', '; sector data');
    table('secVerts', L.sectors.flatMap(s => s.v), false, L.numSectors * NSLOT); out.push('');
    table('secEdges', L.sectors.flatMap(s => s.e), false, L.numSectors * NSLOT); out.push('');
    out.push('; summary data (8 bytes)');
    one('numVerts', L.numVerts); one('numEdges', L.numEdges); one('numSectors', L.numSectors); one('numObj', L.numObj);
    one('playerSpawnX', L.spawn.x, true); one('playerSpawnY', L.spawn.y, true); one('playerSpawnAngle', L.spawn.angle); one('playerSpawnSector', L.spawn.sec);
    one('numEnemies', L.numEnemies); one('numItems', L.numItems); one('numSecrets', L.numSecrets); one('parTime', L.parTime);
    table('secretSectors', L.secretSectors, false, L.numSecrets); out.push('');
    out.push('; sector info'); table('secNumVerts', L.sectors.map(s => s.n), false, L.numSectors); out.push('');
    const old = ca && L.resized && L.numVerts <= OLD_NVERT && L.numEdges <= OLD_NEDGE && L.sectors.every(s => !s.c);      // (a ca65 source of the earlier size, as long as it still fits, is written back in it)
    if (!old) { const c = L.sectors.map(s => s.c || 0); let u = c.length; while (u > 0 && !c[u - 1]) u--; out.push('; the colour scheme of each sector (0-2: the global colours of the view, asm/charhalf.asm cqSchemes)'); table('secColor', c, false, u); out.push(''); }
    out.push('; object data');
    table('objXhi', L.ox, true, L.numObj); out.push(''); table('objYhi', L.oy, true, L.numObj); out.push(''); table('objType', L.ot, false, L.numObj); out.push(''); table('objSec', L.os, false, L.numObj); out.push('');
    const cv = old ? OLD_NVERT : NVERT, ce = old ? OLD_NEDGE : NEDGE;
    out.push('; vertex data'); table('vertX', L.vx, true, L.numVerts, cv); out.push(''); table('vertY', L.vy, true, L.numVerts, cv); out.push('');
    out.push('; edge data (' + MARK + ')'); table('edgeTex', L.tex, false, L.numEdges, ce); out.push(''); table('edgeSec1', L.s1, true, L.numEdges, ce); out.push(''); table('edgeSec2', L.s2, true, L.numEdges, ce); out.push(''); table('edgeLen', L.len, false, L.numEdges, ce);
    const text = out.join('\n') + '\n'.repeat(L.tail === undefined ? 3 : L.tail);
    return L.eol === '\r\n' ? text.split('\n').join('\r\n') : text;      // (the game's files end with two empty lines)
  };

  // ---- geometry and topology
  const dist = (L, a, b) => Math.hypot(L.vx[b] - L.vx[a], L.vy[b] - L.vy[a]);
  const computedLen = (L, a, b) => Math.ceil(dist(L, a, b) - 1e-9);      // (the game's own levels have the length rounded up)
  // every slot that uses the edge: { sec, k, a, b } (a -> b is the direction the sector runs it)
  const usesOf = (L, e) => { const u = []; for (let s = 0; s < L.numSectors; s++) { const S = L.sectors[s]; for (let k = 0; k < S.n; k++) if (S.e[k] === e) u.push({ sec: s, k, a: S.v[k], b: S.v[(k + 1) % S.n] }); } return u; };
  const allUses = L => { const u = Array.from({ length: L.numEdges }, () => []); for (let s = 0; s < L.numSectors; s++) { const S = L.sectors[s]; for (let k = 0; k < S.n; k++) { const e = S.e[k]; if (e < L.numEdges) u[e].push({ sec: s, k, a: S.v[k], b: S.v[(k + 1) % S.n] }); } } return u; };
  const edgeEnds = (L, e) => { const u = usesOf(L, e); return u.length ? [u[0].a, u[0].b] : null; };
  const area2 = (L, s) => { const S = L.sectors[s]; let a = 0; for (let k = 0; k < S.n; k++) { const p = S.v[k], q = S.v[(k + 1) % S.n]; a += L.vx[p] * L.vy[q] - L.vx[q] * L.vy[p]; } return a; };
  const cross = (L, s, k) => { const S = L.sectors[s], n = S.n, a = S.v[k], b = S.v[(k + 1) % n], c = S.v[(k + 2) % n]; return (L.vx[b] - L.vx[a]) * (L.vy[c] - L.vy[b]) - (L.vy[b] - L.vy[a]) * (L.vx[c] - L.vx[b]); };
  const inside = (L, s, x, y) => { const S = L.sectors[s]; for (let k = 0; k < S.n; k++) { const a = S.v[k], b = S.v[(k + 1) % S.n]; if ((L.vx[b] - L.vx[a]) * (y - L.vy[a]) - (L.vy[b] - L.vy[a]) * (x - L.vx[a]) > 0) return false; } return true; };
  const isWall = (L, e) => L.s1[e] < 0 && L.s2[e] < 0;
  const isWindow = (L, e) => texType(L.tex[e]) === WINDOW_T;

  // ---- the checks. sev: 'error' (the game would misbehave or the tables do not fit), 'warn' (suspicious, the game may run), 'info'. where: what the editor selects
  const check = L => {
    const F = [], add = (sev, msg, where = {}) => F.push({ sev, msg, ...where });
    if (L.numVerts > NVERT) add('error', `numVerts ${L.numVerts} is over the table size ${NVERT}`);
    if (L.numEdges > NEDGE) add('error', `numEdges ${L.numEdges} is over the table size ${NEDGE}`);
    if (L.numSectors > NSEC) add('error', `numSectors ${L.numSectors} is over the table size ${NSEC}`);
    if (L.numObj > NOBJ) add('error', `numObj ${L.numObj} is over the table size ${NOBJ}`);
    const nV = Math.min(L.numVerts, NVERT), nE = Math.min(L.numEdges, NEDGE), nS = Math.min(L.numSectors, NSEC), nO = Math.min(L.numObj, NOBJ);
    for (let i = 0; i < nV; i++) if (L.vx[i] < -128 || L.vx[i] > 127 || L.vy[i] < -128 || L.vy[i] > 127) add('error', `vertex ${i} (${L.vx[i]}, ${L.vy[i]}) is outside the signed byte range -128 .. 127`, { vertex: i });
    // sectors
    for (let s = 0; s < Math.min(L.numSectors, NSEC); s++) if ((L.sectors[s].c || 0) >= SCHEMES.length) add('warn', `sector ${s} has the colour scheme ${L.sectors[s].c}: the game has ${SCHEMES.length} (0-${SCHEMES.length - 1})`, { sector: s });
    for (let s = 0; s < nS; s++) {
      const S = L.sectors[s];
      if (S.n < 3 || S.n > NSLOT) { add('error', `sector ${s} has ${S.n} vertices: 3 .. ${NSLOT} fit`, { sector: s }); continue; }
      for (let k = 0; k < S.n; k++) {
        if (S.v[k] >= L.numVerts) add('error', `sector ${s} slot ${k}: vertex ${S.v[k]} does not exist (numVerts ${L.numVerts})`, { sector: s });
        if (S.e[k] >= L.numEdges) add('error', `sector ${s} slot ${k}: edge ${S.e[k]} does not exist (numEdges ${L.numEdges})`, { sector: s });
      }
      if (S.v.slice(0, S.n).some(v => v >= L.numVerts)) continue;
      const a2 = area2(L, s);
      if (a2 >= 0) add('warn', `sector ${s} is not clockwise (area x 2 = ${a2}; the game's sectors run clockwise, y up)`, { sector: s });
      for (let k = 0; k < S.n; k++) if (cross(L, s, k) > 0) { add('warn', `sector ${s} is not convex at slot ${k} (vertex ${S.v[(k + 1) % S.n]})`, { sector: s }); break; }
      const distinct = new Set(S.v.slice(0, S.n)); if (distinct.size !== S.n) add('warn', `sector ${s} uses a vertex twice`, { sector: s });
    }
    // edges
    const uses = allUses(L);
    for (let e = 0; e < nE; e++) {
      const u = uses[e], wall = isWall(L, e), type = texType(L.tex[e]);
      if (L.s1[e] >= 0 !== L.s2[e] >= 0) add('error', `edge ${e}: one of its two sectors is -1 (a wall has both -1, a portal two sectors)`, { edge: e });
      if (L.s1[e] >= L.numSectors || L.s2[e] >= L.numSectors) add('error', `edge ${e}: a sector number (${L.s1[e]}, ${L.s2[e]}) does not exist`, { edge: e });
      if (u.length === 0) { add('warn', `edge ${e} is used by no sector`, { edge: e }); continue; }
      if (u.length !== (wall ? 1 : 2)) add('error', `edge ${e}: used by ${u.length} slot(s), expected ${wall ? 1 : 2} (a ${wall ? 'wall' : 'portal'})`, { edge: e });
      else if (u.length === 2 && !(u[0].a === u[1].b && u[0].b === u[1].a)) add('error', `edge ${e}: its two sectors (${u[0].sec}, ${u[1].sec}) do not run it in opposite directions`, { edge: e });
      if (!wall) for (const x of u) if (L.s1[e] !== x.sec && L.s2[e] !== x.sec) add('error', `edge ${e}: used by sector ${x.sec}, which is not in its sectors (${L.s1[e]}, ${L.s2[e]})`, { edge: e });
      const a = u[0].a, b = u[0].b;
      if (a < L.numVerts && b < L.numVerts) {
        const d = dist(L, a, b); if (d === 0) add('error', `edge ${e} has zero length (vertices ${a} and ${b} are at the same place)`, { edge: e });
        const c = computedLen(L, a, b); if (c > 255) add('error', `edge ${e}: length ${c} does not fit the byte of edgeLen`, { edge: e });
        else if (L.len[e] !== c) add('info', `edge ${e}: edgeLen ${L.len[e]} is not the length ${c}: the output recomputes it`, { edge: e });
      }
      if (isDoorT(type) && wall) add('info', `edge ${e} has a door type but is a wall (a few of the game's levels have such edges: a door normally joins two sectors)`, { edge: e });
      if (type === 0 && !wall) add('warn', `edge ${e} has the type wall but joins two sectors (the type portal: the game takes a portal from its sectors)`, { edge: e });
      if (type === 1 && wall) add('warn', `edge ${e} has the type portal but is a wall (no sector beyond it)`, { edge: e });
      if (type === 3 || type === 15) add('warn', `edge ${e} has the type ${type}, which the game does not use yet`, { edge: e });
      const app = texApp(L.tex[e]);
      if (app >= 12) add('warn', `edge ${e} has the appearance ${app}, which is not defined yet (drawn as texture 0)`, { edge: e });
      if (app >= 8 && app <= 11 && !wall) add('info', `edge ${e} has a jamb appearance but is a portal (only a wall is drawn)`, { edge: e });
      if (app === 7) add('warn', `edge ${e} has the appearance 7, the lit switch: the game sets it when the switch is pressed (a level keeps the switch, 5)`, { edge: e });
      if (isSwitchT(type) && wall && app !== 5 && app !== 7) add('warn', `switch edge ${e}: its appearance is ${app}, not the switch texture 5: it will not light up`, { edge: e });
      if (type === 5 || type === 6) { if (e + 1 >= L.numEdges || !isDoorT(texType(L.tex[e + 1]))) add('warn', `switch edge ${e} (${TYPE_NAMES[type]}) works the door of the next edge, ${e + 1}, which is not a door`, { edge: e }); } else if (type === 7) { if (e < 1 || !isDoorT(texType(L.tex[e - 1]))) add('warn', `switch edge ${e} (${TYPE_NAMES[type]}) works the door of the edge before, ${e - 1}, which is not a door`, { edge: e }); }
      if (isWindow(L, e)) { if (wall) add('warn', `edge ${e} is a window but a wall`, { edge: e }); else if (!u.some(x => L.sectors[x.sec].n === 4)) add('warn', `window edge ${e}: neither of its sectors is a windowsill of 4 vertices (the renderer finds the far edge of a window from a 4 vertex sector)`, { edge: e }); }
    }
    // the tables beyond the counts
    // objects
    for (let o = 0; o < nO; o++) {
      if (L.ot[o] > 26) add('error', `object ${o}: type ${L.ot[o]} does not exist (0 .. 26)`, { object: o });
      if (L.os[o] >= L.numSectors) add('error', `object ${o}: sector ${L.os[o]} does not exist`, { object: o });
      else if (L.sectors[L.os[o]].n >= 3 && L.sectors[L.os[o]].v.slice(0, L.sectors[L.os[o]].n).every(v => v < L.numVerts) && !inside(L, L.os[o], L.ox[o], L.oy[o])) add('warn', `object ${o} (${OBJ_TYPES[L.ot[o]] || '?'}) at (${L.ox[o]}, ${L.oy[o]}) is not inside its sector ${L.os[o]}`, { object: o });
    }
    // spawn, counts
    if (L.spawn.sec >= L.numSectors) add('error', `the spawn sector ${L.spawn.sec} does not exist`);
    else if (!inside(L, L.spawn.sec, L.spawn.x, L.spawn.y)) add('warn', `the spawn (${L.spawn.x}, ${L.spawn.y}) is not inside its sector ${L.spawn.sec}`);
    if (L.spawn.angle > 63) add('warn', `the spawn angle ${L.spawn.angle} is over 63 (64 angles a turn)`);
    const enemies = L.ot.slice(0, nO).filter(t => t <= ENEMY_MAX).length, items = L.ot.slice(0, nO).filter(isItem).length;
    if (L.numEnemies !== enemies) add('warn', `numEnemies is ${L.numEnemies}, the objects have ${enemies} enemies (types 0 .. ${ENEMY_MAX})`);
    if (L.numItems !== items) add('warn', `numItems is ${L.numItems}, the objects have ${items} items`);
    // vertices nothing uses
    const used = new Set(); for (let s = 0; s < nS; s++) for (let k = 0; k < L.sectors[s].n; k++) used.add(L.sectors[s].v[k]);
    for (let v = 0; v < nV; v++) if (!used.has(v)) add('warn', `vertex ${v} (${L.vx[v]}, ${L.vy[v]}) is used by no sector`, { vertex: v });
    return F;
  };

  // ---- split the edge e: a new vertex in the middle (rounded to a whole unit), the edge runs a -> m, a new edge m -> b is appended (so no edge number changes: the doors and switches are addressed by number), and every
  // sector that uses e gets the vertex in its slots (in the direction it runs the edge). Returns { ok, msg, vertex, edge }.
  const splitEdge = (L, e) => {
    const u = usesOf(L, e);
    if (!u.length) return { ok: false, msg: `edge ${e} is used by no sector: nothing to split` };
    if (L.numVerts >= NVERT) return { ok: false, msg: `the level has ${NVERT} vertices already` };
    if (L.numEdges >= NEDGE) return { ok: false, msg: `the level has ${NEDGE} edges already` };
    for (const x of u) if (L.sectors[x.sec].n >= NSLOT) return { ok: false, msg: `sector ${x.sec} has ${NSLOT} vertices already: it has no slot for one more` };
    const a = u[0].a, b = u[0].b, mx = Math.round((L.vx[a] + L.vx[b]) / 2), my = Math.round((L.vy[a] + L.vy[b]) / 2);
    if ((mx === L.vx[a] && my === L.vy[a]) || (mx === L.vx[b] && my === L.vy[b])) return { ok: false, msg: `edge ${e} is too short to split (its ends are ${Math.hypot(L.vx[b] - L.vx[a], L.vy[b] - L.vy[a]).toFixed(1)} units apart: the middle would land on an end, and positions are whole units)` };
    const m = L.numVerts, e2 = L.numEdges; L.vx[m] = mx; L.vy[m] = my; L.numVerts++;
    // the new edge is the old one's twin, except that a door or a switch acts by its edge number (a switch opens the door of the next edge): the new half is then a plain edge of the same texture
    const t = L.tex[e], acts = isDoorT(texType(t)) || isSwitchT(texType(t)); L.tex[e2] = acts ? mkTex(plainType(L, e), texApp(t)) : t; L.s1[e2] = L.s1[e]; L.s2[e2] = L.s2[e]; L.numEdges++;
    // the sectors: the one that runs a -> b gets ..., a, m, b with the edges e, e2; the one that runs b -> a gets b, m, a with the edges e2, e
    for (const x of u.slice().sort((p, q) => p.sec - q.sec || q.k - p.k)) {
      const S = L.sectors[x.sec], fwd = x.a === a;
      S.v.splice(x.k + 1, 0, m); S.e.splice(x.k, 1, ...(fwd ? [e, e2] : [e2, e])); S.v.length = NSLOT; S.e.length = NSLOT;     // (the row stays 8 slots: the last, unused one is dropped)
      S.n++;
    }
    L.len[e] = computedLen(L, a, m); L.len[e2] = computedLen(L, m, b);
    const off = Math.abs(2 * mx - (L.vx[a] + L.vx[b])) + Math.abs(2 * my - (L.vy[a] + L.vy[b]));
    return { ok: true, vertex: m, edge: e2, msg: `edge ${e} split: vertex ${m} at (${mx}, ${my}), the new edge ${e2} runs from it to vertex ${b}` + (off ? ` (the middle was rounded to whole units: the two halves are not exactly in line)` : '') + (acts ? `. Edge ${e} was a ${TYPE_NAMES[texType(t)]}: it keeps that, the new edge ${e2} is a plain edge of the same texture` : '') + (isWindow(L, e) ? `. A window needs a windowsill of 4 vertices: the sector beyond now has ${Math.max(...u.map(x => L.sectors[x.sec].n))}` : '') };
  };

  // ---- split an edge into several pieces at the given whole-unit points (in the order of the first sector's direction a -> b, strictly inside the edge): the edge keeps its number for the first piece (a -> p1), the others are
  // appended (so no edge number changes); every sector that uses the edge gets the vertices in its slots, in its own direction. { ok, msg, vertices: [the new vertices], edges: [the pieces in order a -> b: e first] }
  const splitEdgeAt = (L, e, pts) => {
    const u = usesOf(L, e), k = pts.length;
    if (!u.length) return { ok: false, msg: `edge ${e} is used by no sector: nothing to split` };
    if (k < 1) return { ok: false, msg: 'no split points' };
    if (L.numVerts + k > NVERT) return { ok: false, msg: `the level has ${L.numVerts} vertices: ${k} more do not fit in the table of ${NVERT}` };
    if (L.numEdges + k > NEDGE) return { ok: false, msg: `the level has ${L.numEdges} edges: ${k} more do not fit in the table of ${NEDGE}` };
    for (const x of u) { const n = L.sectors[x.sec].n; if (n + k > NSLOT) return { ok: false, need: { sector: x.sec, slots: n + k, edge: e }, msg: `sector ${x.sec} has ${n} vertices: ${k} more make ${n + k}, and ${NSLOT} is the most. Split the sector first` }; }
    const a = u[0].a, b = u[0].b, dx = L.vx[b] - L.vx[a], dy = L.vy[b] - L.vy[a], l2 = dx * dx + dy * dy; let last = 0, off = 0;
    for (const p of pts) {
      if (!inRange(p.x) || !inRange(p.y)) return { ok: false, msg: `(${p.x}, ${p.y}) is not a pair of whole numbers in -128 .. 127` };
      const tt = ((p.x - L.vx[a]) * dx + (p.y - L.vy[a]) * dy) / l2; if (!(tt > last + 1e-9 && tt < 1 - 1e-9)) return { ok: false, msg: `the split points must run along the edge, from vertex ${a} (${L.vx[a]}, ${L.vy[a]}) to vertex ${b} (${L.vx[b]}, ${L.vy[b]}), each inside it and a whole unit from the one before (at (${p.x}, ${p.y}) it is not)` };
      last = tt; off = Math.max(off, Math.abs((p.x - L.vx[a]) * dy - (p.y - L.vy[a]) * dx) / Math.sqrt(l2));
    }
    const ms = pts.map(p => { const m = L.numVerts++; L.vx[m] = p.x; L.vy[m] = p.y; return m; });
    // a door or a switch acts by its edge number (a switch opens the door of the next edge): the pieces after the first are then plain edges of the same texture
    const t = L.tex[e], acts = isDoorT(texType(t)) || isSwitchT(texType(t));
    const more = pts.map(() => { const n = L.numEdges++; L.tex[n] = acts ? mkTex(plainType(L, e), texApp(t)) : t; L.s1[n] = L.s1[e]; L.s2[n] = L.s2[e]; return n; }), chain = [e, ...more];
    for (const x of u.slice().sort((p, q) => p.sec - q.sec || q.k - p.k)) {
      const S = L.sectors[x.sec], fwd = x.a === a;
      S.v.splice(x.k + 1, 0, ...(fwd ? ms : ms.slice().reverse())); S.e.splice(x.k, 1, ...(fwd ? chain : chain.slice().reverse())); S.v.length = NSLOT; S.e.length = NSLOT; S.n += k;
    }
    const ends = [a, ...ms, b]; chain.forEach((c, i) => { L.len[c] = computedLen(L, ends[i], ends[i + 1]); });
    return { ok: true, vertices: ms, edges: chain, msg: `edge ${e} split into ${k + 1} pieces: the new vertices ${ms.join(', ')} at ${pts.map(p => `(${p.x}, ${p.y})`).join(', ')}, the edges ${chain.join(', ')}` + (off > 0.01 ? ` (whole units: the points are up to ${off.toFixed(2)} off the line)` : '') + (acts ? `. Edge ${e} was a ${TYPE_NAMES[texType(t)]}: it keeps that, the others are plain edges of the same texture` : '') };
  };
  // the points that divide the edge e into n equal pieces, rounded to whole units
  const evenPoints = (L, e, n) => { const u = usesOf(L, e); if (!u.length) return []; const a = u[0].a, b = u[0].b; return Array.from({ length: n - 1 }, (_, i) => ({ x: Math.round(L.vx[a] + (L.vx[b] - L.vx[a]) * (i + 1) / n), y: Math.round(L.vy[a] + (L.vy[b] - L.vy[a]) * (i + 1) / n) })); };

  // ---- split a sector by a chord between its slots k1 < k2 (not neighbours): two sectors, both convex when the sector was. The half with fewer slots (the first on a tie) becomes a new sector, appended; the other keeps the number.
  // A new edge, a portal between the two, is appended. Portals of the edges that moved to the new sector, the objects inside it and the spawn follow it.
  const halves = (L, s, k1, k2) => { const S = L.sectors[s], n = S.n; return { X: { v: S.v.slice(k1, k2 + 1), e: S.e.slice(k1, k2) }, Y: { v: [...S.v.slice(k2, n), ...S.v.slice(0, k1 + 1)], e: [...S.e.slice(k2, n), ...S.e.slice(0, k1)] } }; };
  const polyArea2 = (L, vs) => { let a = 0; for (let k = 0; k < vs.length; k++) { const p = vs[k], q = vs[(k + 1) % vs.length]; a += L.vx[p] * L.vy[q] - L.vx[q] * L.vy[p]; } return a; };
  const polyConvex = (L, vs) => { const n = vs.length; for (let k = 0; k < n; k++) { const a = vs[k], b = vs[(k + 1) % n], c = vs[(k + 2) % n]; if ((L.vx[b] - L.vx[a]) * (L.vy[c] - L.vy[b]) - (L.vy[b] - L.vy[a]) * (L.vx[c] - L.vx[b]) > 0) return false; } return true; };
  const polyInside = (L, vs, x, y) => { for (let k = 0; k < vs.length; k++) { const a = vs[k], b = vs[(k + 1) % vs.length]; if ((L.vx[b] - L.vx[a]) * (y - L.vy[a]) - (L.vy[b] - L.vy[a]) * (x - L.vx[a]) > 0) return false; } return true; };
  const chordProblem = (L, s, k1, k2) => {
    const S = L.sectors[s]; if (!(Number.isInteger(k1) && Number.isInteger(k2) && k1 >= 0 && k2 < S.n && k1 < k2)) return 'the chord goes between two slots of the sector, the first below the second';
    if (k2 - k1 < 2 || S.n - (k2 - k1) < 2) return `slots ${k1} and ${k2} are neighbours: a chord between them is an edge already`;
    const h = halves(L, s, k1, k2), cv = h.X.v.concat([]), cy = h.Y.v.concat([]);
    for (const [name, vs] of [['one', cv], ['the other', cy]]) { const a2 = polyArea2(L, vs); if (a2 === 0) return `the chord runs along the sector's own edges: ${name} half would have no area`; if (a2 > 0) return `${name} half would not run clockwise`; }
    return null;
  };
  const splitSector = (L, s, k1, k2) => {
    if (!(s >= 0 && s < L.numSectors)) return { ok: false, msg: `sector ${s} does not exist` };
    const bad = chordProblem(L, s, k1, k2); if (bad) return { ok: false, msg: bad };
    if (L.numSectors >= NSEC) return { ok: false, msg: `the level has ${NSEC} sectors already` };
    if (L.numEdges >= NEDGE) return { ok: false, msg: `the level has ${NEDGE} edges already` };
    const S = L.sectors[s], h = halves(L, s, k1, k2), nx = h.X.v.length, ny = h.Y.v.length, newIsX = nx <= ny, N = L.numSectors, c = L.numEdges;
    const mv = newIsX ? h.X : h.Y, keep = newIsX ? h.Y : h.X, vA = S.v[k1], vB = S.v[k2];
    // the chord edge: runs v(k2) -> v(k1) in X (closing it), v(k1) -> v(k2) in Y
    mv.e.push(c); keep.e.push(c);
    L.tex[c] = mkTex(1, 0); L.s1[c] = s; L.s2[c] = N; L.numEdges++; L.len[c] = computedLen(L, vA, vB);
    for (const e of mv.e) if (e !== c && e < L.numEdges) { if (L.s1[e] === s) L.s1[e] = N; if (L.s2[e] === s) L.s2[e] = N; }
    let moved = 0; for (let o = 0; o < L.numObj; o++) if (L.os[o] === s && polyInside(L, mv.v, L.ox[o], L.oy[o]) && !(polyInside(L, keep.v, L.ox[o], L.oy[o]) && false)) { L.os[o] = N; moved++; }
    if (L.spawn.sec === s && polyInside(L, mv.v, L.spawn.x, L.spawn.y)) L.spawn.sec = N;
    const pad = a => [...a, ...Array(NSLOT - a.length).fill(0)];
    const col = L.sectors[s].c || 0; L.sectors[s] = { v: pad(keep.v), e: pad(keep.e), n: keep.v.length, c: col }; L.sectors[N] = { v: pad(mv.v), e: pad(mv.e), n: mv.v.length, c: col }; L.numSectors++;
    return { ok: true, sector: N, edge: c, kept: s, msg: `sector ${s} split by the chord from vertex ${vA} to vertex ${vB}: sector ${s} keeps ${keep.v.length} vertices, the new sector ${N} has ${mv.v.length}, joined by the new portal edge ${c}` + (moved ? `; ${moved} object${moved > 1 ? 's' : ''} moved to sector ${N}` : '') };
  };
  // the chords that would do: every pair of slots that is a fair cut, best first. With opts.edge and opts.extra: the half that keeps that edge must have room for opts.extra more slots.
  const suggestCuts = (L, s, opts = {}) => {
    const S = L.sectors[s], out = [];
    for (let k1 = 0; k1 < S.n; k1++) for (let k2 = k1 + 2; k2 < S.n; k2++) {
      if (chordProblem(L, s, k1, k2)) continue; const h = halves(L, s, k1, k2);
      if (!polyConvex(L, h.X.v) || !polyConvex(L, h.Y.v)) continue;
      const nx = h.X.v.length, ny = h.Y.v.length; let fits = true, side = null;
      if (opts.edge !== undefined) { const inX = h.X.e.includes(opts.edge), inY = h.Y.e.includes(opts.edge); if (!inX && !inY) continue; const n = inX ? nx : ny; side = inX ? 'X' : 'Y'; fits = n + (opts.extra || 0) <= NSLOT; }
      out.push({ k1, k2, v1: S.v[k1], v2: S.v[k2], nx, ny, len: Math.hypot(L.vx[S.v[k1]] - L.vx[S.v[k2]], L.vy[S.v[k1]] - L.vy[S.v[k2]]), fits, keepsEdgeIn: side === 'X' ? nx : side === 'Y' ? ny : null });
    }
    return out.filter(c => c.fits).sort((p, q) => Math.abs(p.nx - p.ny) - Math.abs(q.nx - q.ny) || p.len - q.len);
  };

  // ---- a half-wall window (README: windows): the face edge ef of a sector A and the edge eg of a sector B that faces it across a solid gap (both walls, running in opposite directions, as two walls of neighbouring rooms do).
  // The face is split into three pieces (wall, window, wall), the far edge too, and a windowsill sector of 4 vertices is made between the middle pieces: its slots are the face piece backwards, the side from the face to the far
  // edge, the far piece backwards, the side back (the order of asm/levels/e1m0.asm). The window pieces get edgeTex property 1 (EDGE_PROP 8), their sectors (A, sill) and (B, sill). t1 < t2 are the ends of the window along
  // the face edge, as fractions from its start; the far ends are the feet of the perpendiculars. Atomic: a refused or failed window changes nothing.
  const segCross = (ax, ay, bx, by, cx, cy, dx, dy) => { const o = (px, py, qx, qy, rx, ry) => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px)); return o(ax, ay, bx, by, cx, cy) * o(ax, ay, bx, by, dx, dy) < 0 && o(cx, cy, dx, dy, ax, ay) * o(cx, cy, dx, dy, bx, by) < 0; };
  const insertWindow = (L, ef, eg, t1, t2) => {
    t1 = t1 === undefined ? 1 / 3 : t1; t2 = t2 === undefined ? 2 / 3 : t2;
    const W = clone(L), fail = (msg, extra) => ({ ok: false, msg, ...(extra || {}) }), uf = usesOf(W, ef), ug = usesOf(W, eg);
    if (ef === eg) return fail('the face and the far edge are the same edge');
    if (!(ef >= 0 && ef < W.numEdges && eg >= 0 && eg < W.numEdges)) return fail('an edge that does not exist');
    if (uf.length !== 1 || ug.length !== 1 || !isWall(W, ef) || !isWall(W, eg)) return fail(`both edges must be walls, each used by one sector (edge ${ef} is used by ${uf.length}, edge ${eg} by ${ug.length}${isWall(W, ef) && isWall(W, eg) ? '' : '; a portal is not a wall'})`);
    if (texType(W.tex[ef]) !== 0 || texType(W.tex[eg]) !== 0 || texApp(W.tex[ef]) > 6 || texApp(W.tex[eg]) > 6) return fail('both edges must be plain walls (no door, jamb, switch or window)');
    const A = uf[0].sec, B = ug[0].sec; if (A === B) return fail(`both edges are sector ${A}'s: a window joins two sectors`);
    if (!(t1 > 0 && t2 < 1 && t1 < t2)) return fail('the window runs from a fraction t1 to a larger t2 along the face edge, both between 0 and 1');
    const a = uf[0].a, b = uf[0].b, g0 = ug[0].a, g1 = ug[0].b, fx = W.vx[b] - W.vx[a], fy = W.vy[b] - W.vy[a], gx = W.vx[g1] - W.vx[g0], gy = W.vy[g1] - W.vy[g0];
    if (fx * gx + fy * gy >= 0) return fail(`the edges do not face each other: edge ${ef} runs from (${W.vx[a]}, ${W.vy[a]}) to (${W.vx[b]}, ${W.vy[b]}) and edge ${eg} the same way (the walls of two neighbouring rooms run in opposite directions)`);
    if (W.sectors[A].n + 2 > NSLOT) return fail(`sector ${A} has ${W.sectors[A].n} vertices: the window adds 2 (${W.sectors[A].n + 2}), and ${NSLOT} is the most. Split the sector first`, { need: { sector: A, slots: W.sectors[A].n + 2, edge: ef } });
    if (W.sectors[B].n + 2 > NSLOT) return fail(`sector ${B} has ${W.sectors[B].n} vertices: the window adds 2 (${W.sectors[B].n + 2}), and ${NSLOT} is the most. Split the sector first`, { need: { sector: B, slots: W.sectors[B].n + 2, edge: eg } });
    if (W.numVerts + 4 > NVERT || W.numEdges + 6 > NEDGE || W.numSectors + 1 > NSEC) return fail('the tables have no room for 4 vertices, 6 edges and a sector');
    const P = { x: Math.round(W.vx[a] + fx * t1), y: Math.round(W.vy[a] + fy * t1) }, Q = { x: Math.round(W.vx[a] + fx * t2), y: Math.round(W.vy[a] + fy * t2) };
    const foot = p => { const u = ((p.x - W.vx[g0]) * gx + (p.y - W.vy[g0]) * gy) / (gx * gx + gy * gy); return { x: Math.round(W.vx[g0] + u * gx), y: Math.round(W.vy[g0] + u * gy), u }; };
    const Gp = foot(P), Gq = foot(Q); if (!(Gq.u > 0 && Gq.u < Gp.u && Gp.u < 1)) return fail('the window does not fit in the far edge: the perpendiculars from its ends do not land inside edge ' + eg + ' in order');
    const idxF = texApp(W.tex[ef]), idxG = texApp(W.tex[eg]);
    const r1 = splitEdgeAt(W, ef, [P, Q]); if (!r1.ok) return fail(r1.msg, r1.need ? { need: r1.need } : {});
    const r2 = splitEdgeAt(W, eg, [{ x: Gq.x, y: Gq.y }, { x: Gp.x, y: Gp.y }]); if (!r2.ok) return fail(r2.msg, r2.need ? { need: r2.need } : {});
    const [vp, vq] = r1.vertices, [vGq, vGp] = r2.vertices, faceMid = r1.edges[1], farMid = r2.edges[1], sideP = W.numEdges++, sideQ = W.numEdges++, S = W.numSectors++;
    for (const [c, ia] of [[sideP, idxF], [sideQ, idxF]]) { W.tex[c] = mkTex(0, ia); W.s1[c] = -1; W.s2[c] = -1; }
    W.tex[faceMid] = mkTex(WINDOW_T, idxF); W.s1[faceMid] = A; W.s2[faceMid] = S; W.tex[farMid] = mkTex(WINDOW_T, idxG); W.s1[farMid] = B; W.s2[farMid] = S;
    W.sectors[S] = { v: [vq, vp, vGp, vGq, 0, 0, 0, 0], e: [faceMid, sideP, farMid, sideQ, 0, 0, 0, 0], n: 4, c: W.sectors[A].c || 0 };
    for (const [c, p, q] of [[faceMid, vp, vq], [farMid, vGq, vGp], [sideP, vp, vGp], [sideQ, vGq, vq]]) W.len[c] = computedLen(W, p, q);
    // the sill must be a clockwise convex quadrilateral that crosses nothing
    const sill = [vq, vp, vGp, vGq];
    if (polyArea2(W, sill) >= 0 || !polyConvex(W, sill)) return fail('the windowsill would not be a clockwise convex quadrilateral: the two edges do not face each other squarely enough for whole-unit points');
    for (let e = 0; e < W.numEdges; e++) { if ([faceMid, farMid, sideP, sideQ].includes(e)) continue; const en = edgeEnds(W, e); if (!en) continue; for (const [p, q] of [[vp, vGp], [vGq, vq]]) if (en[0] !== p && en[1] !== p && en[0] !== q && en[1] !== q && segCross(W.vx[p], W.vy[p], W.vx[q], W.vy[q], W.vx[en[0]], W.vy[en[0]], W.vx[en[1]], W.vy[en[1]])) return fail(`the windowsill would cross edge ${e}: something else lies in the gap between the two edges`); }
    for (let t = 0; t < W.numSectors; t++) { if (t === S) continue; for (const v of W.sectors[t].v.slice(0, W.sectors[t].n)) if (!sill.includes(v) && polyInside(W, sill, W.vx[v], W.vy[v]) && polyArea2(W, sill) !== 0) { const strict = sill.every((p, k) => { const q = sill[(k + 1) % 4]; return (W.vx[q] - W.vx[p]) * (W.vy[v] - W.vy[p]) - (W.vy[q] - W.vy[p]) * (W.vx[v] - W.vx[p]) < 0; }); if (strict) return fail(`vertex ${v} of sector ${t} lies inside the windowsill: something else lies in the gap between the two edges`); } }
    const before = check(L).filter(f => f.sev === 'error').length, after = check(W).filter(f => f.sev === 'error');
    if (after.length > before) return fail('the window would make an error: ' + after[0].msg);
    const newWarn = check(W).filter(f => f.sev === 'warn').length - check(L).filter(f => f.sev === 'warn').length; if (newWarn > 0) return fail('the window would make a warning: ' + check(W).filter(f => f.sev === 'warn')[0].msg);
    for (const k of Object.keys(W)) L[k] = W[k];
    return { ok: true, sector: S, edges: { faceMid, farMid, sideP, sideQ, faceWallA: ef, faceWallB: r1.edges[2], farWallA: eg, farWallB: r2.edges[2] }, vertices: { vp, vq, vGp, vGq }, points: { P: { x: W.vx[vp], y: W.vy[vp] }, Q: { x: W.vx[vq], y: W.vy[vq] }, Gp: { x: W.vx[vGp], y: W.vy[vGp] }, Gq: { x: W.vx[vGq], y: W.vy[vGq] } }, msg: `window made: the face edge ${ef} is now ${ef}, ${faceMid} (the window), ${r1.edges[2]}; the far edge ${eg} is ${eg}, ${farMid} (the window), ${r2.edges[2]}; the windowsill is the new sector ${S} (vertices ${sill.join(', ')}) with the side walls ${sideP} and ${sideQ}` };
  };

  // ---- the edits of the page. Each returns { ok, msg }; a refused edit changes nothing.
  const inRange = v => Number.isInteger(v) && v >= -128 && v <= 127;
  // the edges that have the vertex v at an end (the lengths to recompute when it moves)
  const edgesAtVertex = (L, v) => { const r = new Set(); for (let s = 0; s < L.numSectors; s++) { const S = L.sectors[s]; for (let k = 0; k < S.n; k++) if (S.v[k] === v || S.v[(k + 1) % S.n] === v) r.add(S.e[k]); } return [...r].filter(e => e < L.numEdges); };
  const relen = (L, edges) => { for (const e of edges) { const en = edgeEnds(L, e); if (en && en[0] < L.numVerts && en[1] < L.numVerts) L.len[e] = Math.min(255, computedLen(L, en[0], en[1])); } };
  const setVertex = (L, i, x, y) => {
    if (!(i >= 0 && i < L.numVerts)) return { ok: false, msg: `vertex ${i} does not exist` };
    if (!inRange(x) || !inRange(y)) return { ok: false, msg: `(${x}, ${y}) is not a pair of whole numbers in -128 .. 127 (the world is a byte)` };
    L.vx[i] = x; L.vy[i] = y; relen(L, edgesAtVertex(L, i)); return { ok: true, msg: `vertex ${i} is at (${x}, ${y})` };
  };
  // the end 'a' or 'b' of the edge e (as its first sector runs it) becomes the vertex v: in every sector that uses the edge, the slot of that end. The neighbouring edge of each of those sectors ends (or starts) there too.
  const setEdgeEnd = (L, e, which, v) => {
    const u = usesOf(L, e); if (!u.length) return { ok: false, msg: `edge ${e} is used by no sector` };
    if (!(v >= 0 && v < L.numVerts)) return { ok: false, msg: `vertex ${v} does not exist (0 .. ${L.numVerts - 1})` };
    const a0 = u[0].a, touched = new Set();
    for (const x of u) { const S = L.sectors[x.sec], fwd = x.a === a0, pos = (which === 'a') === fwd ? x.k : (x.k + 1) % S.n; S.v[pos] = v; touched.add(x.sec); }
    const es = new Set(); for (const s of touched) for (let k = 0; k < L.sectors[s].n; k++) es.add(L.sectors[s].e[k]); relen(L, [...es].filter(q => q < L.numEdges));
    return { ok: true, msg: `the ${which === 'a' ? 'start' : 'end'} of edge ${e} is vertex ${v}` };
  };
  const setTex = (L, e, byte) => { if (!(e >= 0 && e < L.numEdges) || !Number.isInteger(byte) || byte < 0 || byte > 255) return { ok: false, msg: 'edgeTex is a byte, 0 .. 255' }; L.tex[e] = byte; return { ok: true, msg: `edge ${e}: edgeTex ${byte}` }; };
  const setEdgeSectors = (L, e, s1, s2) => { if (!(e >= 0 && e < L.numEdges) || ![s1, s2].every(s => Number.isInteger(s) && s >= -1 && s < Math.max(L.numSectors, 1))) return { ok: false, msg: 'the sectors are -1 (a wall) or a sector number' }; L.s1[e] = s1; L.s2[e] = s2; const ty = texType(L.tex[e]); if (ty <= 1) L.tex[e] = mkTex(plainType(L, e), texApp(L.tex[e])); return { ok: true, msg: `edge ${e}: sectors ${s1}, ${s2}` }; };

  // ---- what is at a point of the world (the page's click): a vertex, an object (or the spawn), an edge, or the sector it is in. tol: the reach in world units (a few pixels at the current zoom).
  const distSeg = (px, py, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy; let u = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0; u = Math.max(0, Math.min(1, u)); return Math.hypot(px - (ax + u * dx), py - (ay + u * dy)); };
  const sectorAt = (L, x, y) => { for (let s = 0; s < L.numSectors; s++) if (L.sectors[s].n >= 3 && L.sectors[s].v.slice(0, L.sectors[s].n).every(v => v < L.numVerts) && inside(L, s, x, y)) return s; return -1; };
  const pick = (L, x, y, tol) => {
    let best = null, bd = tol;
    for (let v = 0; v < L.numVerts; v++) { const d = Math.hypot(L.vx[v] - x, L.vy[v] - y); if (d <= bd) { bd = d; best = { kind: 'vertex', index: v }; } }
    if (best) return best;
    for (let o = 0; o < L.numObj; o++) { const d = Math.hypot(L.ox[o] - x, L.oy[o] - y); if (d <= bd) { bd = d; best = { kind: 'object', index: o }; } }
    if (Math.hypot(L.spawn.x - x, L.spawn.y - y) <= bd) return { kind: 'spawn', index: 0 };
    if (best) return best;
    bd = tol;
    for (let e = 0; e < L.numEdges; e++) { const en = edgeEnds(L, e); if (!en || en[0] >= L.numVerts || en[1] >= L.numVerts) continue; const d = distSeg(x, y, L.vx[en[0]], L.vy[en[0]], L.vx[en[1]], L.vy[en[1]]); if (d <= bd) { bd = d; best = { kind: 'edge', index: e }; } }
    if (best) return best;
    const s = sectorAt(L, x, y); return s >= 0 ? { kind: 'sector', index: s } : null;
  };

  // ---- editing helpers the page uses
  const recomputeLengths = L => { for (let e = 0; e < L.numEdges; e++) { const en = edgeEnds(L, e); if (en && en[0] < L.numVerts && en[1] < L.numVerts) L.len[e] = Math.min(255, computedLen(L, en[0], en[1])); } return L; };
  const recomputeCounts = L => { const nO = Math.min(L.numObj, NOBJ); L.numEnemies = L.ot.slice(0, nO).filter(t => t <= ENEMY_MAX).length; L.numItems = L.ot.slice(0, nO).filter(isItem).length; return L; };
  // ---- delete a sector. The edges it shares with other sectors stay, as walls of those (the portal is gone: both sectors fields -1, the type a wall, the appearance kept if it is a texture); the edges only it used, and the vertices
  // only it used, are removed and the numbers above them close up; the sectors above it are one lower (the edges' sector fields, the objects', the spawn's, the secret sectors'). Refused: an object in it, the spawn, the last sector.
  const deleteProblem = (L, s) => {
    if (!(s >= 0 && s < L.numSectors)) return 'no such sector';
    if (L.numSectors <= 1) return 'the level would have no sector';
    const objs = []; for (let o = 0; o < L.numObj; o++) if (L.os[o] === s) objs.push(o);
    if (objs.length) return `sector ${s} holds ${objs.length === 1 ? 'object' : 'objects'} ${objs.slice(0, 6).join(', ')}${objs.length > 6 ? ' ...' : ''}: move or delete ${objs.length === 1 ? 'it' : 'them'} first`;
    if (L.spawn.sec === s) return 'the player spawns in this sector: give the spawn another sector first';
    return null;
  };
  const deleteSector = (L, s) => {
    const why = deleteProblem(L, s); if (why) return { ok: false, msg: why };
    const S = L.sectors[s], mine = S.e.slice(0, S.n), uses = allUses(L), removeE = new Set(), toWall = [];
    for (const e of mine) { if (e >= L.numEdges || removeE.has(e) || toWall.includes(e)) continue; if (uses[e].some(u => u.sec !== s)) toWall.push(e); else removeE.add(e); }
    const usedElsewhere = new Set(); for (let q = 0; q < L.numSectors; q++) if (q !== s) for (let k = 0; k < L.sectors[q].n; k++) usedElsewhere.add(L.sectors[q].v[k]);
    const removeV = new Set(S.v.slice(0, S.n).filter(v => v < L.numVerts && !usedElsewhere.has(v)));
    // the shared edges become walls of the other sector
    for (const e of toWall) { const ty = texType(L.tex[e]), ap = texApp(L.tex[e]); L.s1[e] = -1; L.s2[e] = -1; if (!isSwitchT(ty)) L.tex[e] = mkTex(0, ap <= 6 ? ap : 0); }
    const eMap = [], vMap = []; let ne = 0, nv = 0;
    for (let e = 0; e < L.numEdges; e++) eMap[e] = removeE.has(e) ? -1 : ne++;
    for (let v = 0; v < L.numVerts; v++) vMap[v] = removeV.has(v) ? -1 : nv++;
    const sMap = q => q < 0 ? q : q < s ? q : q > s ? q - 1 : -1;
    const keepE = a => { const o = []; for (let e = 0; e < L.numEdges; e++) if (eMap[e] >= 0) o.push(a[e]); while (o.length < NEDGE) o.push(0); return o; };
    const keepV = a => { const o = []; for (let v = 0; v < L.numVerts; v++) if (vMap[v] >= 0) o.push(a[v]); while (o.length < NVERT) o.push(0); return o; };
    L.tex = keepE(L.tex); L.s1 = keepE(L.s1).map(sMap); L.s2 = keepE(L.s2).map(sMap); L.len = keepE(L.len); L.vx = keepV(L.vx); L.vy = keepV(L.vy);
    L.sectors.splice(s, 1); L.sectors.push({ v: z(NSLOT), e: z(NSLOT), n: 0, c: 0 });
    for (const X of L.sectors) { X.v = X.v.map(v => (vMap[v] === undefined || vMap[v] < 0) ? 0 : vMap[v]); X.e = X.e.map(e => (eMap[e] === undefined || eMap[e] < 0) ? 0 : eMap[e]); }
    for (let o = 0; o < L.numObj; o++) L.os[o] = sMap(L.os[o]);
    L.spawn.sec = sMap(L.spawn.sec);
    const sec = []; for (let i = 0; i < L.numSecrets; i++) { const q = sMap(L.secretSectors[i]); if (q >= 0) sec.push(q); }
    const lost = L.numSecrets - sec.length; L.numSecrets = sec.length; while (sec.length < 8) sec.push(0); L.secretSectors = sec;
    L.numSectors--; L.numEdges -= removeE.size; L.numVerts -= removeV.size;
    return { ok: true, edgesRemoved: removeE.size, walls: toWall.length, vertsRemoved: removeV.size, msg: `sector ${s} deleted: ${removeE.size} edge${removeE.size === 1 ? '' : 's'} and ${removeV.size} vert${removeV.size === 1 ? 'ex' : 'ices'} removed, ${toWall.length} shared edge${toWall.length === 1 ? '' : 's'} left as walls of the neighbours; the sectors above it are one lower${lost ? '; it was a secret sector' : ''}` };
  };
  const clone = L => JSON.parse(JSON.stringify(L));
  // the edge's two ends from the first sector that uses it, and which slots, for the page's panel
  return { deleteSector, deleteProblem, NSEC, NSLOT, NVERT, NEDGE, NOBJ, SCHEMES, OLD_NVERT, OLD_NEDGE, TYPE_NAMES, APP_NAMES, OBJ_TYPES, texType, texApp, mkTex, isDoorT, isSwitchT, plainType, fromOld, MARK, parse, emit, check, splitEdge, splitEdgeAt, evenPoints, splitSector, suggestCuts, chordProblem, insertWindow, polyInside, pick, sectorAt, distSeg, usesOf, allUses, edgeEnds, edgesAtVertex, setVertex, setEdgeEnd, setTex, setEdgeSectors, inRange, area2, inside, isWall, isWindow, computedLen, recomputeLengths, recomputeCounts, clone, dist, s8, u8, z };
})();
if (typeof module !== 'undefined') module.exports = LevelLib;

// sky.mjs (generators) -- the SKYBOX ceiling (HALFRES, the colour scheme 3): a second render step after the walls. Where no wall is (above a wall column's top, in the upper half of the view) the
// pixel row r (0 at the top of the view .. 39 at the horizon) of the column c is the texel SKY_TEX[s + r] of a 64-byte sky column, s = the start of the mountain profile at the column's view angle:
//   s = SKY_PROFILE[(5 * playerAngle + COLOFF[c]) mod 160]
// The texture is blue (the pixel pattern 10, the global colour $d023) for its top 32 rows and black (00) for the bottom 32, so the mountains are black from the row 32 - s down (their top is 8 + s rows above
// the horizon: s 0 .. 24, the table is the mountain height). 160 angles make the half circle (1.125 degrees each: 80 columns are the 90 degree view), the same again for the other hemisphere (320 a turn, 5 a
// game angle). COLOFF[c] is the angle of the column from the left edge of the view (atan((c + 0.5 - 40) / 40) in those units, + 40: the columns of the view are linear in the tangent, not in the angle).
// The routine is bank 1's own RAM (the disk file PCQSKY, at SKY_ADDR): _cq_present calls it after the pair loop (CR $7e), it returns at once when the scheme is not 3 (cqSkyOn, the common RAM byte the game sets).
import { assemble } from '../tools/asm.mjs';
import { BAND_PAGE, CQ_FNB, R } from './charhalf.mjs';

export const SKY_ADDR = 0x0e00;                  // bank 1's own RAM ($0400-$23ff holds only the window texture's page, cqFnb, cqRows: 0e00-23ff is free)
export const SKY_ENTRY = SKY_ADDR + 0x240;       // the routine
export const SKY_PAIR = SKY_ENTRY + 3;          // the routine for one pair (the heights in cqH1 cqH2, the cell in cqCOL): the window's face pass calls it after it drew a pair
export const SKY_ON = 0x02a1, SKY_BASE = 0x02a0; // common RAM: the scheme is 3; 5 * the player's angle mod 160 (the game sets them before the frame)
const CQ_H = 0x0200, CQ_BACK = 0x03b3 + 51, CQ_REA = 0x0336;      // cqREa: per pair, the rows of a window's pair; $ff any other; $fe a pair of a sector with the skybox (hsDrawWall marks it)
export const SKY_TEX = Array.from({ length: 64 }, (_, i) => i < 32 ? 2 : 0);      // a pixel pattern a row: 2 = blue, 0 = black
// the mountains: a start offset 0 .. 24 at each of the 160 angles (sums of sines with a whole number of cycles over the half circle, so that it wraps)
export const SKY_PROFILE = Array.from({ length: 160 }, (_, i) => {
  const t = 2 * Math.PI * i / 160, v = 12 + 6.5 * Math.sin(3 * t) + 3.5 * Math.sin(7 * t + 1) + 2.5 * Math.sin(13 * t + 2) + 1.5 * Math.sin(29 * t + 4);
  return Math.max(0, Math.min(24, Math.round(v)));
});
export const SKY_COLOFF = Array.from({ length: 80 }, (_, c) => Math.round(Math.atan((c + 0.5 - 40) / 40) * 160 / Math.PI) + 40);      // 0 .. 80
// the quadrants of a char (generators/charhalf.mjs hrcharset): the left column's upper pixel UL = bits 7 5, lower LL = bits 3 1; the right column's UR = bits 6 4, LR = bits 2 0 (the pixel's two bits: high, low)
const UL = p => ((p & 2) << 6) | ((p & 1) << 5), LL = p => ((p & 2) << 2) | ((p & 1) << 1), UR = p => ((p & 2) << 5) | ((p & 1) << 4), LR = p => ((p & 2) << 1) | (p & 1);
// the char of a band from the texels of its two pixel rows i, i + 1 (upper, lower): the left column's and the right column's halves
export const SKY_AL = Array.from({ length: 64 }, (_, i) => i < 63 ? UL(SKY_TEX[i]) | LL(SKY_TEX[i + 1]) : 0);
export const SKY_AR = Array.from({ length: 64 }, (_, i) => i < 63 ? UR(SKY_TEX[i]) | LR(SKY_TEX[i + 1]) : 0);
export const SKY_TAB = Array.from({ length: 240 }, (_, i) => SKY_PROFILE[i % 160]);      // the profile twice over (the index is the base 0 .. 159 + COLOFF 0 .. 80)
if (SKY_PROFILE.some(v => v > 24)) throw new Error('the mountain profile is over 24');

// layout of the image: the tables, then the routine at SKY_ENTRY
const T = { colOff: 0, skTab: 80, aL: 320, aR: 384, pgL: 448, pgH: 468, entL: 488, entH: 508, vars: 528 };      // offsets from SKY_ADDR (vars: 24 bytes)
let img = null;
export const hrSkyImage = () => {
  if (img) return img;
  const a = k => SKY_ADDR + T[k], hex = v => '$' + v.toString(16);
  const build = ent => {
    const L = [];
    const V = ['vP', 'vTL', 'vTR', 'vUL', 'vDL', 'vUR', 'vDR', 'vKF', 'vKM', 'vCell', 'vK', 'vMask', 'vJ2', 'vC', 'vHL', 'vHR', 'vCL', 'vCR', 'vUCL', 'vDCL', 'vUCR', 'vDCR', 'vCap'];
    V.forEach((n, i) => L.push(`${n} = ${hex(a('vars') + i)}`));
    L.push(`colOff = ${hex(a('colOff'))}`, `skTab = ${hex(a('skTab'))}`, `aL = ${hex(a('aL'))}`, `aR = ${hex(a('aR'))}`, `pgL = ${hex(a('pgL'))}`, `pgH = ${hex(a('pgH'))}`, `entL = ${hex(a('entL'))}`, `entH = ${hex(a('entH'))}`,
      `cqH = ${hex(CQ_H)}`, `cqBack = ${hex(CQ_BACK)}`, `cqFnb = ${hex(CQ_FNB)}`, `cqSkyOn = ${hex(SKY_ON)}`, `cqSkyB = ${hex(SKY_BASE)}`, `cqREa = ${hex(CQ_REA)}`, 'ptr = $fc');
    L.push('* = ' + hex(SKY_ADDR));
    L.push(...SKY_COLOFF.length ? ['\t!byte ' + SKY_COLOFF.join(', ')] : []);
    L.push('\t!byte ' + SKY_TAB.join(', '), '\t!byte ' + SKY_AL.join(', '), '\t!byte ' + SKY_AR.join(', '));
    L.push('\t!byte ' + Array.from({ length: 20 }, (_, j) => BAND_PAGE[j] & 255).join(', '), '\t!byte ' + Array.from({ length: 20 }, (_, j) => BAND_PAGE[j] >> 8).join(', '));
    L.push('\t!byte ' + ent.map(v => (v - 1) & 255).join(', '), '\t!byte ' + ent.map(v => (v - 1) >> 8).join(', '));
    L.push('\t!fill 24, 0', '* = ' + hex(SKY_ENTRY));
    L.push('cqSky:', '\tjmp sk_all', '\tjmp sk_pr',
      // all the pairs the walls of the sectors with the skybox marked (cqREa = $fe: hsDrawWall): the heights from cqH, no upper limit
      'sk_all:', '\tlda cqSkyOn', '\tbne sk_on', '\trts', 'sk_on:', '\tlda #0', '\tsta vP',
      // the pair's byte: $ff nothing, $fd the left column has the sky, $fe the right, $fc both (a column without it gets the limit $ff: no sky); under $fc it is a window's pair: the face pass does it
      'sk_lp:', '\tldx vP', '\tlda cqREa,x', '\tcmp #$fc', '\tbcc sk_ln', '\tcmp #$ff', '\tbeq sk_ln', '\tsta vK', '\tlda #0', '\tsta vCL', '\tsta vCR', '\tlda vK', '\tand #2', '\tbeq sk_d1', '\tlda #$ff', '\tsta vCL', 'sk_d1:', '\tlda vK', '\tand #1', '\tbeq sk_d2', '\tlda #$ff', '\tsta vCR', 'sk_d2:', '\ttxa', '\tasl', '\ttax', '\tlda cqH,x', '\tsta vHL', '\tlda cqH+1,x', '\tsta vHR',
      '\tlda cqBack', '\tclc', '\tadc vP', '\tsta vCell', '\tjsr sk_body',
      'sk_ln:', '\tinc vP', '\tlda vP', '\tcmp #40', '\tbne sk_lp', '\trts',
      // one pair (the window\'s face pass): the heights of the wall in cqH1 cqH2 = $f9 $fa, the limits above which there is no sky in $fe $ff (0: none), the cell in cqCOL = $fb
      'sk_pr:', '\tlda cqSkyOn', '\tbne sk_pr1', '\trts', 'sk_pr1:', '\tlda $f9', '\tsta vHL', '\tlda $fa', '\tsta vHR', '\tlda $fe', '\tsta vCL', '\tlda $ff', '\tsta vCR', '\tlda $fb', '\tsta vCell', '\tsec', '\tsbc cqBack', '\tsta vP',
      // the pair: the start of the mountains at each of its two columns
      'sk_body:', '\tlda vP', '\tasl', '\ttax', '\tlda colOff,x', '\tclc', '\tadc cqSkyB', '\ttay', '\tlda skTab,y', '\tsta vTL',
      '\tlda colOff+1,x', '\tclc', '\tadc cqSkyB', '\ttay', '\tlda skTab,y', '\tsta vTR',
      // the rows where each quadrant is sky: the upper pixel from k = h >> 1 (the row k has the pixels d = 2k, 2k + 1 above the horizon), the lower from (h + 1) >> 1; and below the limit c: k < c >> 1, k < (c + 1) >> 1 (none: 127)
      '\tlda vHL', '\tlsr', '\tsta vUL', '\tadc #0', '\tsta vDL', '\tlda vHR', '\tlsr', '\tsta vUR', '\tadc #0', '\tsta vDR',
      '\tlda vCL', '\tbeq sk_c1', '\tcmp #$ff', '\tbne sk_c0', '\tlda #0', '\tsta vUCL', '\tsta vDCL', '\tbeq sk_c2', 'sk_c0:', '\tlsr', '\tsta vUCL', '\tadc #0', '\tsta vDCL', '\tbcc sk_c2', 'sk_c1:', '\tlda #127', '\tsta vUCL', '\tsta vDCL',
      'sk_c2:', '\tlda vCR', '\tbeq sk_c3', '\tcmp #$ff', '\tbne sk_c5', '\tlda #0', '\tsta vUCR', '\tsta vDCR', '\tbeq sk_c4', 'sk_c5:', '\tlsr', '\tsta vUCR', '\tadc #0', '\tsta vDCR', '\tbcc sk_c4', 'sk_c3:', '\tlda #127', '\tsta vUCR', '\tsta vDCR', 'sk_c4:',
      '\tlda vCL', '\tora vCR', '\tsta vCap',
      '\tlda vDL', '\tcmp vDR', '\tbcs sk_a1', '\tlda vDR', 'sk_a1:', '\tsta vKF',
      '\tlda vUL', '\tcmp vUR', '\tbcc sk_a2', '\tlda vUR', 'sk_a2:', '\tsta vKM',
      '\tlda vKM', '\tcmp #20', '\tbcc sk_w', '\tjmp sk_next', 'sk_w:',
      // limited (the opening of a window): no row is sky in both columns to the top of the view: the masked rows, from the upper limit down
      '\tlda vCap', '\tbeq sk_nc', '\tlda vDCL', '\tcmp vDCR', '\tbcs sk_cl', '\tlda vDCR', 'sk_cl:', '\tsta vKF', '\tjmp sk_part', 'sk_nc:',
      // the rows that are sky in both columns (k >= kfull): the band j = 19 - k from the top; the code runs j = 19 .. 0, entered at j = 19 - kfull
      '\tlda vKF', '\tcmp #20', '\tbcc sk_f', '\tjmp sk_part', 'sk_f:', '\teor #$ff', '\tclc', '\tadc #20', '\ttax', '\tlda entH,x', '\tpha', '\tlda entL,x', '\tpha', '\trts');
    for (let j = 19; j >= 0; j--) L.push(`skr${j}:`, '\tldy vTL', `\tlda aL+${2 * j},y`, '\tldy vTR', `\tora aR+${2 * j},y`, '\tldy vCell', `\tsta ${hex(BAND_PAGE[j])},y`);
    L.push('sk_part:',
      // the rows between: a column is sky in a quadrant from its row on (and below its limit): the chars are masked, and go over what the pair loop drew
      '\tlda vKF', '\tbne sk_pk', '\tjmp sk_fin', 'sk_pk:', '\tcmp #20', '\tbcc sk_p1', '\tlda #20', 'sk_p1:', '\tsec', '\tsbc #1', '\tsta vK',
      'sk_row:', '\tlda vK', '\tcmp vKM', '\tbcs sk_rg', '\tjmp sk_fin', 'sk_rg:',
      '\tlda #0', '\tldx vK',
      '\tcpx vUL', '\tbcc sk_m1', '\tcpx vUCL', '\tbcs sk_m1', '\tora #$a0', 'sk_m1:',
      '\tcpx vDL', '\tbcc sk_m2', '\tcpx vDCL', '\tbcs sk_m2', '\tora #$0a', 'sk_m2:',
      '\tcpx vUR', '\tbcc sk_m3', '\tcpx vUCR', '\tbcs sk_m3', '\tora #$50', 'sk_m3:',
      '\tcpx vDR', '\tbcc sk_m4', '\tcpx vDCR', '\tbcs sk_m4', '\tora #$05', 'sk_m4:',
      '\tsta vMask', '\tlda #19', '\tsec', '\tsbc vK', '\ttax', '\tlda pgL,x', '\tsta ptr', '\tlda pgH,x', '\tsta ptr+1', '\ttxa', '\tasl', '\tsta vJ2',
      '\tlda vTL', '\tclc', '\tadc vJ2', '\ttay', '\tlda aL,y', '\tsta vC', '\tlda vTR', '\tclc', '\tadc vJ2', '\ttay', '\tlda aR,y', '\tora vC', '\tand vMask',
      '\tldy vCell', '\tora (ptr),y', '\tsta (ptr),y', '\tdec vK', '\tbmi sk_fin', '\tjmp sk_row',
      // the pair may hold something in every row next time (the sky is over rows the walls do not fill)
      'sk_fin:', '\tldy vCell', '\tlda #' + 4 * R, '\tsta cqFnb,y',
      'sk_next:', '\trts');
    return L;
  };
  let r = assemble(build(Array(20).fill(SKY_ENTRY + 1)));
  const lab = n => { const v = r.labels.get(n); return typeof v === 'object' ? v.v : v; };
  const ent = Array.from({ length: 20 }, (_, j) => lab('skr' + j));
  r = assemble(build(ent));
  const entry = r.labels.get('cqSky'), ev = typeof entry === 'object' ? entry.v : entry;
  if (ev !== SKY_ENTRY) throw new Error('the sky routine is at ' + ev.toString(16));
  if (r.hi > 0x1700) throw new Error('the sky image is too long: to $' + r.hi.toString(16));
  const bytes = new Uint8Array(r.hi - SKY_ADDR); for (let i = 0; i < bytes.length; i++) bytes[i] = r.mem[SKY_ADDR + i];
  img = { bytes, labels: r.labels, size: bytes.length }; return img;
};

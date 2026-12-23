// math.mjs -- the program's math tables as generators: each returns an array of byte values; index.mjs turns it into asm lines. Every formula was found by matching
// the original hand-pasted `.byte` tables exactly (tests: node mjs/generators/check.mjs), so the build output is unchanged.

// log2tab[i], i = 0..255: 256 * log2(1 + i/256), rounded -- the fractional part of log2 of a mantissa in [1, 2)
export const log2tab = () => Array.from({ length: 256 }, (_, i) => Math.min(255, Math.round(256 * Math.log2(1 + i / 256))));

// exp2tab[i], i = 0..255: 256 * (2^((i + 1/2)/256) - 1), floored -- the inverse of log2tab, evaluated at bucket centres
export const exp2tab = () => Array.from({ length: 256 }, (_, i) => Math.min(255, Math.floor(256 * (2 ** ((i + 0.5) / 256) - 1))));

// sintab[i], i = 0..63: 127 * sin(2 pi i / 64), truncated toward zero: one full turn in 64 steps, signed bytes
export const sintab = () => Array.from({ length: 64 }, (_, i) => Math.trunc(127 * Math.sin(2 * Math.PI * i / 64)));

// QUARTER-SQUARE MULTIPLICATION: a*b = floor((a+b)^2/4) - floor((a-b)^2/4). Two tables of 512 entries, each split into a low-byte and a high-byte table:
//   square1[i] = floor(i^2 / 4)              i = 0..511     (a + b, never negative)
//   square2[j] = floor((j - 255)^2 / 4)      j = 0..511     (a - b + 255, so the index is never negative)
// The original program builds these at run time (_generateMulTab); MULTAB=static builds them here, at build time, into HILUTS.
const sq = i => Math.floor(i * i / 4);
export const square1lo = () => Array.from({ length: 512 }, (_, i) => sq(i) & 255);
export const square1hi = () => Array.from({ length: 512 }, (_, i) => sq(i) >> 8);
export const square2lo = () => Array.from({ length: 512 }, (_, j) => sq(Math.abs(j - 255)) & 255);
export const square2hi = () => Array.from({ length: 512 }, (_, j) => sq(Math.abs(j - 255)) >> 8);

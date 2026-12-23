// shot.mjs <d64> <out.png> [cycles] -- boot a disk on x128 in warp, stop after exactly `cycles` emulated cycles, save the screen.
// Deterministic: the same disk and the same cycle count give the same picture, so two builds that are the same program give the same PNG.
import { runToExit } from './tools/vice.mjs';
import { existsSync, unlinkSync } from 'fs';
import { resolve } from 'path';
const [d64, png, cyc = '30000000'] = process.argv.slice(2);
if (existsSync(png)) unlinkSync(png);
const ok = await runToExit(['-ntsc', '-warp', '-limitcycles', cyc, '-40col', '-exitscreenshotvicii', resolve(png), '-autostart', resolve(d64), '-autostart-warp'], 240000, { label: 'shot' });
console.log(ok && existsSync(png) ? `saved ${png}` : `NO screenshot (exited ${ok})`);
process.exit(existsSync(png) ? 0 : 1);

# vicdoom128 -- the C=128 game, built from assembly by the mjs stack (no cc65)

```
git submodule update --init   # mjs/vendor/lest: lest-c64's tools (d64lib; tools/layout, the layout engine library), branch tools-compact-overlap
node mjs/build.mjs            # -> mjs/build/doom128.d64        (needs node and exomizer)
node mjs/test-all.mjs         # build + test: generators, levels, the title menu, game state, render check: on the headless machine, about 30 seconds   (HEADLESS=0: in x128, about 5 minutes)
```

The game began as a port of the cc65 build (`make128.bat`): every module was translated to assembly and checked byte for byte against the original until the build ran. That
check is retired. **`mjs/asm/*.asm` are the source now**, and the build is free to change: the layout engine is on, four low-memory files are merged into the main program, and a
drawing bug of the original is fixed. What stays fixed is *behaviour*, checked in x128 against baselines recorded from the original game.

## What is where

| path | what |
|---|---|
| `mjs/asm/*.asm` | the 24 game modules: the hand-written code, and the C modules as compiler output with the C statements and the C file's comments as `;` lines. **Source: edit them.** |
| `mjs/asm/rt/*.asm` | the cc65 runtime library, 81 modules (disassembled once from the original; no source existed) + `_equates.asm` (KERNAL / system symbols) |
| `mjs/asm/levels/`, `mjs/asm/music/` | levels 2-9 and all the music, each assembled on its own at its load address (`blobs.mjs`): the separately loadable files |
| `mjs/assets/text/` | the text screens (help, victory, credits, order), raw |
| `mjs/modules.json` | the link order |
| `doom_c128_cc65.cfg`, `mjs/layout/merged.cfg` | the memory map (original / with stackcode, sluts, lowcode, hicode merged into the main program: the default) |
| `mjs/link.mjs` | the link step: modules -> layout engine -> one assembly -> `build/img/*` (+ `syms.json`, `vars.json`, `segments.json` for the tests) |
| `mjs/build.mjs` | link, exomizer-pack the main program, write the disk |
| `mjs/tools/asm.mjs` | the assembler (grown from lest's asm6502.mjs: ca65's expression rules, long-branch macros, illegal opcodes, `!res`, PETSCII charmap) |
| `mjs/generators/` | the math tables as formulas (`!gen name` in the asm); `check.mjs` compares them with the original's tables (`golden.json`) |
| `mjs/vendor/lest` | git submodule, tfisher98/lest-c64 @ tools-compact-overlap: `src/d64lib.js` and `tools/layout/` (the layout engine as a library) |
| `mjs/layout/` | this program's inputs to the engine: `zp.json` (the zero-page pool), `zpprobe.json` (what the KERNAL writes), `merged.cfg` |
| `mjs/tools/vice.mjs`, `shot.mjs`, `scenario.mjs`, `binmon.mjs` | x128 harness: launch (never more than 3 VICE), monitor session, screenshots, scripted scenarios, attach to a running emulator |
| `mjs/tools/emu.mjs`, `colcheck.mjs`, `vicshot.mjs`, `mjs/replay.mjs` | a 6502 emulator to replay a frame from a memory dump, the render invariant, a screen renderer for dumps |
| `mjs/zpprobe.mjs`, `zpmap.mjs`, `tools/classify.mjs` | the zero-page analysis (below) |
| `mjs/translate-*.mjs`, `tools/rtgen.mjs`, `gen-cc65.sh`, `tools/ca65tr.mjs`, `ccomments.mjs`, `refimage.mjs` | the one-time porting tools. They overwrite the asm: they refuse to run without `PORTING=1` |

## The build

`link.mjs` options (environment): `LAYOUT=0` layout engine off; `MERGE=0` the four files stay disk files loaded at start-up (the original's arrangement); `MULTAB=static` build the
quarter-square multiply tables at build time (measured: -68 bytes of image, +938 packed: off).

- **Layout engine** (library: `mjs/vendor/lest/tools/layout`, unit tests `node mjs/vendor/lest/tools/layout/test.mjs`). Pass 1 is zero-page promotion: BSS variables whose address nobody takes
  are ranked by instructions shortened per byte and packed into the pool (`layout/zp.json`, conservative: see below). Their lines leave the BSS, `name = $xx` equates go to a generated
  ZEROPAGE chunk, and a generated `zpinit` (called from `zerobss`, which uses `__BSS_RUN__`/`__BSS_SIZE__`) clears them. First run: 22 variables in 26 bytes, 321 instructions shortened,
  **-2,275 emulated cycles per game frame (-0.94%)** over the level 1 walk (`node mjs/cyc.mjs <d64> <imgDir>`).
- **Merged files** (`MERGE`, default on): stackcode, sluts, lowcode and hicode are load/run segments of the main program (ld65's `load = X, run = Y`), assembled at their run addresses, stored after
  HILUTS, and copied out by a generated `copyimg` that `zerobss` calls first thing (the images sit where the BSS and the multiply tables go). 28 files on the disk. Levels, music,
  sounds and textures stay separate files. (exomizer cannot do this itself: given several files it crunches one contiguous range, which would decrunch zeros over the system pages.)
- **Generators**: `!gen log2tab` etc. in the asm expand through `generators/index.mjs`; `!ifopt NAME=value` / `!else` / `!endif` select code by option.
- **The fix**: `drawColumn`'s "same height as last time" shortcut trusted `fullheight`, but `drawColumnTransparent` overwrote the `height` and `texY` it reuses without invalidating it. After a frame ending in
  transparent objects, the next frame's first wall columns with the same h as the last one were drawn with the object's height (clamped to 32: columns at full clipped height). It showed in the
  original in about 1 of 37 frames of the level 1 walk. Found from a frame dumped from an interactive x128 (replayed in `emu.mjs`, `replay.mjs`); `test-colcheck.mjs` is the regression test.

## How it is tested

`node mjs/test-all.mjs`:
1. the build; the math generators against the original's tables; the level and music files assembled from source against the original's raw files;
2. x128 boots the disk to the title screen;
3. **game state** (`test-state.mjs`): a scenario stops the machine at the k-th call of `_readInput` (once per frame) and pokes the keys the game would have scanned, so what happens depends on frame counts, not time.
   `level1`: new game, walk, turn, fire, use, strafe, back. `levels`: the game's own next-level path loads each of levels 2-9 and its music from the DISK, in god mode, and walks. At every checkpoint all 449 variables
   are compared **by name** with `tests/baseline/*.json`, recorded from the ORIGINAL game, via `build/img/vars.json`, so no address is baked into a test. Skipped: timing-dependent ones (`tests/volatile.json`), layout-dependent ones
   (tables of addresses, cc65 scratch registers, startup code: `tests/layout-dependent.json`) and ones changed on purpose (`tests/changed.json`, with the reason). When a change of behaviour is meant, record the baselines
   from the new build (`node mjs/test-state.mjs record <d64> <imgDir> <scenario>`) and say why in the commit;
4. **render**: `test-colcheck.mjs` captures the whole memory every 10 frames of the walk and replays each state's next frame in the emulator: every `drawColumn` call must draw the rows its h asks for.

Not compared: whole-memory dumps of two runs (VICE's host-time-dependent parts make even two runs of the same disk differ in cycle counts by a few hundred thousand; the per-frame cycle counts between breakpoints, in contrast,
repeat to a couple of cycles).

## Cleaning up cc65's code

cc65 passes arguments on a software stack (`sp`, $02/$03; `pusha`, `pushax`, `ldaxysp`, `incsp`...: 24-53 cycles a push) and widens every byte to 16 bits. The measurements:
- `tools/survey.mjs`: 274 functions (87 compiled C, 187 hand-written asm). **No function is on a call-graph cycle (no recursion) and no C function is reachable from the IRQ handler**
  (it calls only `updateInput`, which does not use the software stack). The one indirect call (`callax`, the enemy actions) is given an edge to every function whose address is taken.
  So every function is a PROCEDURE: its arguments may live in static cells. `layout/procedures.json` is the marking, with a `converted` flag per function.
- `profile.mjs` + `tools/emu.mjs` (a 6502 with cycle counts): captures the whole memory at the start of game-loop iterations in x128 and replays each iteration in the emulator, attributing every cycle to
  its routine. It reproduces VICE (216,897 emulated cycles per iteration against VICE's ~240,000; the rest is what the VIC steals and the interrupts). Before the clean-up the software-stack helpers were
  **8.1%** of the frame (17,645 cycles) and the 16-bit promotion helpers 3.1% (6,468), concentrated in a few functions: `_drawWall` (7,256 stack cycles), `_drawSpans`, `_drawObjectsInSector`,
  `_try_move`, `_push_out`, `_drawObject`.
- `tools/promo-scan.mjs`: the widening idioms in the compiled code: 62 sign extensions, 123 zero extensions, 8 compares of two widened values, 46 16-bit stack-operand ops; mostly in the same functions.
- **Done, in order** (emulated cycles per game-loop iteration on the level 1 walk; each step passed `test-all`):

  | step | cycles / iteration | saved |
  |---|---|---|
  | cc65 as ported (survey baseline) | 216,897 | |
  | `drawColumn`, `drawColumnTransparent` take their arguments in static cells (by hand) | 211,358 | -5,539 |
  | **`tools/procconv.mjs`**: the 39 C functions with arguments | 210,162 | -1,196 |
  | `procconv`: 17 hand-written asm routines that take stack arguments (`getEdgeIndex`, `div88`, ...) | 204,426 | -5,736 |
  | `procconv` with `TOSC=1` (expression temporaries) and `tools/overlay.mjs` (frames) | 198,475 | -5,951 |
  | | | **-18,422 (-8.5%)** |

  Software-stack helpers went from 8.1% of the frame to 1.0%; the 16-bit promotion helpers from 3.1% to 2.7%. CODE grew 199 bytes, BSS shrank from 674 to 545.
- **`tools/procconv.mjs`** (`report`, `plan`, `PORTING=1 ... apply`, `asmlist`): follows the stack depth through every function (labels, branches, conditional exits, tail calls, `inc sp` runs;
  the model balances on all 87 C functions, which is its own check) and rewrites: a callee's prologue push -> a store into `<fn>_args` (the image of the frame it had), its `(sp),y` reads -> the cell,
  its exits pop nothing; a caller's argument pushes -> stores into the callee's cells (`pushw`, `pushwysp` become loads; every other offset drops by the bytes of the pushes that are gone), or, where a call
  between the push and the call could reach the callee again, a copy-and-pop just before the call (none needed so far). Dead `ldy/iny/dey` are removed. `tools/fixbranch.mjs` makes the short
  branches the longer code pushed out of range long. `layout/procedures.json` records what is converted. Cells are ordinary BSS: the layout engine promotes the hot ones to zero page.
- **`TOSC=1`**: `pushax ... tossubax` pairs whose life contains nothing else that uses the cell go through the one cell `_tosc` and `asm/tosc.asm`'s `_c` variants of the helpers (49 sites).
- **`tools/overlay.mjs`** (link time, on by default): static locals of functions that cannot be active together share one area, laid out like a stack (56 frames, 300 -> 63 bytes). Argument cells are not
  overlaid. **The tests no longer compare those locals** (212 names skipped; `vars.json` marks them `overlay`): what is compared is the 1640 + 3485 values of the game's own variables. `LAYOUT=0` and
  `OVERLAY=0` builds no longer fit below HILUTS ($9800); they exist for diagnosis only.
- **Not done, and why.** The 16-bit promotion left is mostly real 16-bit work: `_drawWall`'s shifts and multiplies on screen coordinates and log/exp products (`shrax1`, `asrax4`, `aslax1`, ...),
  `ldaxi` on `int` tables. The byte-compare idioms (`pusha0 ... tosicmp`, sign extensions of `signed char` for `==`) are ~1,500 cycles spread over ~100 sites, none above 0.03% of the frame,
  and each needs its flags and X traced: a hand job for `_drawWall` (7.9% of the frame by itself) would pay more. About half of every frame is `drawColumn`'s inner loop (hand-written already).
  `tools/hotlines.mjs` lists the hottest source lines of the last `profile.mjs` run.

## The zero page

The pool is measured, not guessed: **a byte is free unless the game uses it or the KERNAL touches it after the game has started.** `zpmap.mjs` builds `layout/zp.json` from
- the game's own use (`tools/zpowners.mjs`): the CPU port, the named zero-page variables, every literal zero-page operand, and every zero-page address the code reaches *by name* through an equate (`KEY_COUNT`, `ST`, `CURS_X` ...);
- `layout/zpprobe.json`: every zero-page byte KERNAL code **read or wrote** once the game was running (below). Nothing is reserved on a guess any more (the old policy held back all of `$90-$ff`).

Result: **74 free bytes** (`$1e-$2f $3e $3f $8a-$8f $96 $97 $9b $9c $a5-$ab $b0-$b6 $bd-$bf $c1 $c2 $c5 $c8-$cb $ce $cf $da-$df $ea $ed $ee $f2 $f7 $f9-$ff`) where there were 26; the KERNAL uses 60 bytes. With 57 variables promoted
instead of 22: 797 instructions shortened instead of 413, CODE -382 bytes, about -2,000 cycles per frame.

**`zpprobe.mjs`** arms at the game's own entry (`$1c0d` the second time: the first is the packer's decruncher) so the boot is not counted, and combines two views, because neither is complete:
- `trace store` on the bytes nobody owns: this sees what VICE's own **traps** write. Loading a file does not run the KERNAL's IEC code; VICE intercepts it and sets `$a4` (17,446 times in one run), `$ae`... directly, which no
  instruction trace can see (a first version without it promoted a variable into `$a4` and the level loads overwrote it: the game-state test caught it).
- `trace exec` on the ROM (`$c000-$ffff`) and the KERNAL's RAM routines (`$0200-$03ff`), decoding each instruction's zero-page operands (`lda ($c3),y` reads `$c3` and `$c4`; `lda $d0,x` uses X): VICE does not report zero-page loads.
Stores are only traced on bytes the disk under test has not promoted a variable into (the game would hit the tracepoint millions of times), so there are two probe disks with different pools (`ZP_POOL=...`): run A, then run B
`MERGE=1` into the same file. Pool B must avoid the bytes run A found the KERNAL using:
```
ZP_POOL='$1e-$2f,$3e-$3f,$8a-$8f' node mjs/build.mjs mjs/build/probe-A.d64 && cp -r mjs/build/img mjs/build/img-probe-A
node mjs/zpprobe.mjs rom mjs/layout/zpprobe.json mjs/build/probe-A.d64 mjs/build/img-probe-A 1e-2f,3e-3f,8a-8f
ZP_POOL='$a5-$ab,$b0-$b6,$da-$df,$f9-$fe' node mjs/build.mjs mjs/build/probe-B.d64 && cp -r mjs/build/img mjs/build/img-probe-B
MERGE=1 node mjs/zpprobe.mjs rom mjs/layout/zpprobe.json mjs/build/probe-B.d64 mjs/build/img-probe-B a5-ab,b0-b6,da-df,f9-fe
node mjs/zpmap.mjs && node mjs/build.mjs
```

The scenario `rom` (tests/scenarios.mjs) is a **closed loop**: a driver sees the game's state each frame (menu, item, level, health, frame counter) and presses the next key when the game is ready. It reaches the title menu, options and
volumes, the controls and credits text screens, new game, level load, the pause menu, the automap, the end-of-level and victory screens, death, and a second new game; the probe prints which game routines were reached (`runMenu x3,
load_full_text_screen x4, load_data_file x16, automap, meltScreen x2, summaryScreen, victoryScreen ...`). The text screens wait for a key through the KERNAL's own key count, which the probe answers at `_scan_keyboard`.
**What it cannot show** is a ROM path the scenario did not take (a disk error, a screen scrolling at the bottom row ...): a repeat run added no byte, which is evidence, not proof. Cheats are compiled out (`#if 0`).
`classify.mjs` ranks the next candidates (the analysis itself is the library's: refs, zero-page save sites, pointers, page assumptions -> FIXED / PAGE / ALIGN / MOVE).

## VICE rules

`tools/vice.mjs` never lets more than `MAXVICE` (default 2, at most 3) emulators run at once: each launch takes a slot file in `mjs/build/tmp/vice-slots/`, and it kills only the process tree it started. The text monitor is resynchronised on connect.
To look at an interactive x128 start it with `-binarymonitor` (port 6502) and use `tools/binmon.mjs`: the binary monitor can be attached to repeatedly, while the text monitor (6510) serves ONE connection ever.
Without a monitor: `bsave "path" 0 0 ffff` in the monitor window, then `tools/vicshot.mjs` renders the screen and `replay.mjs` replays the frame.

## BIGVIEW=1: the 16x10 character view (work in progress, branch `wip-bigview`)

`BIGVIEW=1 node mjs/build.mjs` builds the 3D view as **16x10 characters (64x80 multicolour pixels)** instead of 8x8 (32x64), with the existing column renderer. The default build is unchanged (test-all passes, same bytes).
`link.mjs` defines the window as equates (`BV_W BV_HW BV_H BV_HH BV_COLS BV_ROWS BV_NEAR`) and the sources switch the structural parts with `!ifopt BIGVIEW=1`.
- **Projection**: twice the scale both ways, so the field of view is the same and the window is wider than it is tall. `leftShift4ThenDiv` shifts by 5 (screen x), `div128over` doubles h and saturates at 255, `drawWall`'s ray slope is `x4/64` (`<<2`, per-column step `dy>>5`), `drawColumn`'s texture step is `curY/16`. `testFilled(0) > 32` ("close enough to hit") becomes `> 64` (`BV_NEAR`). The `curYforh` cache is indexed by h/2, so it keeps 128 entries.
- **Buffer**: `$2800-$2cff` (1280 bytes, in the area reserved above the character set), laid out like the character cells themselves, column by column, 10 cells = 80 bytes per column. 80 is not a power of two, so `drawColumn` looks a column's start up in `colLo/colHi`. Character code = 64 + 10*column + row (chars 64-223, `$2200-$26ff`).
- **Screen**: columns 12-27, rows 1-10 (the pause menu starts at row 11). `_setupBitmapBig` sets it up for gameplay; the title screen, logo and automap keep the 8x8 window and its `$BE00` buffer, and `_setupBitmap` blanks the big window first. The death melt works on 16 columns x 10 rows.
- **Cost**: the column loop is 4x the area. Emulated cycles per level-1 iteration, 8x8 -> 16x10: ~198,000 -> ~397,000 (inner loop 54%, clear+copy of the 1280-byte buffer 5%). the packed program grows 217 bytes (16,783 -> 17,000).
- **Known limits of the first draft**: objects still clamp their height at 127 (`hc`), which can show a close object in front of a wall that is closer still; the automap and the death melt in BIGVIEW were not exercised by a scripted run (`tools/bigshot.mjs` plays the level-1 walk and writes PNGs of the screen).

## LINWALL=1: wall heights from a line (work in progress, branch `wip-linwall`)

`LINWALL=1 node mjs/build.mjs` (with or without `BIGVIEW=1`). 1/z is linear in the screen column, so the height of a wall (h = K/curY) is a straight line across its columns. `drawWall` used to compute, for every column, the ray-wall depth (a 16x8 multiply), `div128over` (log + exp), and a cache of the first depth seen for each height (`_curYforh`). With LINWALL it computes the depth at the wall's first column only, and from it the line:

    w = K / curY (8.16, one log and one 24-bit exp)         dw per column = -w * dstep / den   (two more logs, one exp)

(`den` is the ray's denominator, which steps by `dstep` a column and is proportional to w). The columns after it are one 24-bit add, drawn or not (a column hidden behind an object still steps). drawColumn's depth comes from a generated table `_curYlo/_curYhi` (K/(h+1/2), 128 entries; the BIGVIEW build halves the entry of h/2 for h >= 128) instead of the run-time cache. The texture column t is still a division per column (the next step: solve for the columns where the texture index changes, as LEST's seam positions do).

Measured (tools/wallcap.mjs plays the level-1 walk and records every wall and every drawColumn; tools/viewmodel.mjs compares with exact floating-point geometry, rows of h, columns with h below the full-height cutoff):

| build | exact h columns | worst error | cycles/iteration | packed program |
|---|---|---|---|---|
| default, original | 91.7% | 1 row | 197,648 | 16,781 |
| default, LINWALL | 92.1% | 1 row | 189,731 (-4.0%) | 17,168 |
| BIGVIEW | 56.2% | 2 rows (3 columns) | 397,022 | 16,972 |
| BIGVIEW + LINWALL | 90.8% | 1 row | 380,222 (-4.2%) | 17,365 |

(BIGVIEW's heights were all even: it doubled the integer height. The line keeps the fraction.) `tests/changed-linwall.json` lists the variables whose values follow the heights (`filled`, `texY`, ...) and are skipped by test-state when LINWALL=1; the render check and the automap test pass, and all game-logic variables equal the baseline.

## CHARQUAD=1: the whole screen as an 80x48 quadrant display (work in progress, branch `wip-charquad`)

`CHARQUAD=1 node mjs/build.mjs` (LINWALL=1 recommended). The 3D view is the full 40x24 character screen in multicolour text mode: every char is 4 quadrants of 2 bits, its code is the 8 bits, so the
view is 80x48 four-colour "pixels" (the textures' own four levels). No HUD, no text, no objects yet (below). Design and numbers: `tools/charquad.mjs` (the model), `generators/charquad.mjs` (the tables).

- **Textures** are expanded at boot (`asm/cqexpand.asm`, 2.2M cycles) from the 3.3 KB `ptextures` into bank 1 as *column-stride* data: a column is 51 bytes (3 copies for pair spacing 0/1/2 x (row 0 + 16
  rows); row 0 is the ceiling/floor row, so wall edges are exact to a pixel), in a 64-byte slot, a texture is 4 pages: column = `$4000 + 1024 tex + 64 texI`. 26 KB of bank 1. The stride tables
  (12 char rows x 128 heights) and `xlate` are the disk file `PCQDATA`, loaded into bank 1 at `$a800` by the KERNAL (`SETBNK` 1).
- **Pass A / pass B**: `drawWall` is unchanged (80 columns, the BIGVIEW slope `x4/64`, the original height scale K=32768, so a full-height wall is h >= 24 and 127 is the table's limit); `_drawColumn`
  (`asm/charquad.asm`) only records the column (h, texture-column pointer). `_displayRenderFrame` then calls `_cq_present`: 40 column pairs through the unrolled loop (12 rows x 59 cycles),
  and flips `$d018` between the screens at `$0400` and `$2400` (the draw loop's 24 store operands are retargeted with one `eor`).
- **Memory**: RCR `$d506 = $07` shares the bottom 16K between the banks. The draw loop, the column arrays and the expander are in `CQLOW` (`$3000`), the quadrant charset in `CQCHAR` (`$2800`), see
  `layout/merged.cfg`. The pass runs with the MMU CR = `$4e` (bank 1, KERNAL ROM visible): the KERNAL's interrupt entry saves CR and runs the game's handler with CR = 0 (bank 0), so IRQs need no care.
  The screen buffers must NOT sit in `$0800-$0dff`: the KERNAL keeps variables there (a drawn frame in `$0a0f` made every disk load wait for an RS-232 that does not exist).
- **Objects**: the full-height ones (`drawObject` with `drawColumn`, not `drawColumnTransparent`: barrels, items) are recorded like wall columns, in the same pass: a char's left column can be a wall and its right
  column an object, since the pair loop gives every column its own height and texture. The enemies and the pillar are "solid" in `enemy.asm`'s tables, so they go this way too (the texture is stored bottom row first: the expander reads it from the last row).
  The transparent ones (items, barrels, corpses: pieces of a sprite-sheet texture, colour 0 transparent) are drawn after the pair loop, before the flip: `_cq_present` calls `_drawTransparentObjects`, and
  `_drawColumnTransparent` (`asm/charquad.asm`) walks the piece pixel by pixel from the original textures (still at `$a000` in bank 0), up from the floor line, merging the 2-bit values into the char codes.
  `typeAtCenterOfView` etc. are set in `drawObject` as before: the player logic reads them in the next frame.
- **Not yet**: HUD, level name, messages (`_cputsxy` etc. return at once while the quad display is
  on), the death melt; the automap and the text screens switch the video back (`_cq_leave`). `drawWall` also gets a guard for `numer = 0` (the original's `div88` never returns for it; the finer rays reach it).
- **Numbers** (profile.mjs, 11 iterations of level 1): 149,568 cycles per iteration with LINWALL (176k without; the default build is 190k): the pass is 28.7k + 3k driver; the wall columns (80 a frame)
  are 29k + 7k (`_drawColumn`) + log/exp; the remaining big item is the texture column per ray (`div88` + a multiply, ~190 + 90 cycles): the texture-boundary solve would remove most of it.
- **Tests**: `CHARQUAD=1 LINWALL=1 node mjs/test-all.mjs`: level 1 game state equals the baselines (`tests/changed-charquad.json` lists what objects-not-drawn and the new view change), the screen equals
  the model at 4 frames (`test-charquad.mjs frames`, `tools/cqcheck.mjs`), the level-change path runs through (`test-charquad.mjs levels`), the automap. `tools/cqspike.mjs` is the stand-alone spike
  of the draw loop on x128; `tools/cqshot.mjs <d64> <img> <hit> <out>` saves a frame as a PNG.

## HALFRES=1: the quadrant display at 2-line resolution (work in progress, branch `wip-charquad`)

`HALFRES=1 CHARQUAD=1 LINWALL=1 node mjs/build.mjs`. The view is **40 bands of 4 raster lines** (raster 56-215) instead of 24 rows of 8: every band is a char row whose glyph lines 0-1 are the upper pixel row
and 2-3 the lower, so the picture is 80x80 chunky pixels (4 wide x 2 lines). Heights are on twice the original scale (`TALL=1`, like BIGVIEW's: `h` is a byte, up to 255; `getWidthFromHeight` is the
original's; `BV_H`/`BV_HH` stay 48/24 for the automap, the view's own are `HR_H`/`HR_HH` = 80/40). `generators/charhalf.mjs` is the single source of the map; `asm/charhalf.asm` the code.
- **How the VIC is made to show it.** A badline every 4 lines (YSCROLL = the line's low bits, written before each band), the char row counter never reaches 7, so VCBASE stays where it is and **every
  band reads the first 40 bytes of its own 1K page**: the page and VIC block come from `$d018` / `$dd00` per band (`$d506` bit 6: the VIC reads RAM bank 1). The second buffer is bytes 40-79 of the same
  pages: the first row (raster 48) runs its 8 lines (hidden by the illegal mode), RC reaches 7, VCBASE = 40. So the plot code is the same for both: `Y` = column + 0 or 40, no flip, no patching.
  Spikes that proved each step: `tools/vicspike2.mjs` (43 pages via `$d018`+`$dd00`), `vicspike4.mjs` (both buffers, the whole frame).
- **Interrupts.** One NMI for two bands, from a CIA 2 timer; raster IRQs only for the frame (47, 51, 210, 215, 219, 225, 227, 251). The timer (A, continuous, 8 lines = 504 cycles PAL, 520 NTSC) is
  started once, at `_cq_enter` (`cqSync`), at a cycle of a raster line known to a cycle: a double raster IRQ (the second in a line of nops) and a burn of a counted number of cycles, so the first
  instruction of its NMI is at cycle 32-38 of the line 55 + 8k (the 7 cycles of jitter are the instruction the NMI interrupts). The NMI (`cqNmi`, 62 cycles + the 7 of the entry; `$fffa` in both banks)
  reads `$d012` (X = 55 + 8k) and takes three bytes of `cqTab[X..X+4]`: `$d018` (page of band 2k), `$dd00` (the VIC block: a pair does not cross a block) and the last, `$d018` (page of band 2k + 1). The
  two `$d011` are constants (`$18`: YSCROLL 0, the badline of line 56 + 8k; `$1c`: YSCROLL 4, the badline 4 lines on), the ack of the timer is `cmp $dd0d` (it keeps A, the page of band 2k + 1). The order:
  `$d018`, **`$d011` ($18)**, `$dd00`, then `ldx #$1c`, `cmp $dd0d`, `stx $d011`, `sta $d018`: the last store that has to be before the badline is at offset 34 of the NMI. **Two edges of the window**, both
  measured with a frame per setting in VICE (`build/nmisweep3.mjs`: the first period of the timer, `CQ_SYD*` = -2 + d; the pixels that differ from an older build's frame outside the face):
  - the LATE edge: the store that makes the next line a badline (`$d011`, and `$dd00` for the page the DMA reads) must be done by cycle ~12 of that line. Later, the VIC starts the DMA late and **the first one
    or two columns read the CPU's bus**: a green cell at the left of the view (the colour nibble is the instruction on the bus: `cmp $dd0d` = `$cd $0d $dd`, colour 13). The first sequence had `$d011` last (offset
    38) and the tuning sat on this edge (PAL d = 1 was the first setting without the cell: no margin, so a machine a cycle later than VICE showed it often); with `$d011` before `$dd00` the late edge is beyond d = -5;
  - the EARLY edge: the second `$d011` must be after the DMA (cycle 55). **The reads between the stores (`lda`, `ldx #`, `cmp`, the `stx`'s fetches) are where the DMA stops the CPU**; an NMI that starts too early gets
    through them before cycle 12 and stores `$d011` in the middle of the DMA: the picture breaks. On the 6526A: NTSC is right up to d = 1 and breaks at 3, PAL is right up to d = 3 and breaks at 5.
  **The two CIA variants differ by a cycle: the old 6526 raises the timer's NMI one cycle later than the 6526A** (VICE: `-cia2model 0` / `1`, via `VICE_EXTRA`; its window is the same, one setting on).
  The tuning is well inside both edges for both chips: **PAL d = 0 (`CQ_SYDP = -2`), NTSC d = -1 (`CQ_SYDN = -3`)**; `build/verify3.mjs` takes frames at three hits in both standards under both chips: no glitch
  pixel. (A single frame is not a test: the jitter, which instruction the NMI interrupts, differs from frame to frame; and a few pixels that differ are a glitch, not noise: the face's 18 are the only noise.) The IRQ 51 turns the timer's NMI on (the timer runs
  all the time, so its phase is the raster's; the flags are cleared first), the IRQ 210 turns it off and writes the short latch. **NTSC** (65 cycles a line, 263 lines: the frame is 32 periods and 455
  cycles): the period that starts at the underflow after line 210 is the short one (455: 7 lines), the IRQ 215 writes the long latch back; in PAL (312 lines = 39 periods) the two latches are the same. The
  delay of the start is measured, not computed: a badline in the burn loop takes 43 cycles (`CQ_SYT`, `CQ_SYTN`, `CQ_SYDP/N`; `tools/nmitrace`-like: break at `cqNmi` and read LIN/CYC of the monitor).
  The frame IRQ latches the buffer to show and calls the game's tick (`playSoundIrq` is now a subroutine; `playSoundIrqV` is the handler for the text screens). **In an IRQ CR = 0 (the KERNAL mode): BASIC's
  ROM is over `$4000-$bfff`; in the game mode (CR `$3e`, `$7e`) there is no ROM, and the handlers run with the CR they interrupted: their copy in that bank's RAM** (the mirrored block, below); a handler
  in main RAM hangs the machine in a way that looks like a random crash. Per game frame this is 10,000 cycles less than the one IRQ a band (143,303 -> 133,641 in the headless machine, which models the timer and its NMI).
- **Memory (bank 1).** 40 band pages: `$4800-$7fff`, `$8800-$bfff`, `$c000-$cfff`, `$e000-$ffff` (the character sets are at `$4000`, `$8000`, `$d000`, made at boot). A page's first 80 bytes are the two
  buffers' rows; the rest holds the data: texture t's 16 columns (51 bytes, none crossing a 256 boundary), the stride rows (20 x 256, page aligned, `$b000-$cfff`, one disk file `PCQDATA`), xlate, the
  raw textures for the overlay (`$e800-$f7ff`). The pass runs with CR = `$7e` (bank 1, no ROM, I/O on); an IRQ there goes through `cqIrqStub`, the vector in bank 1's RAM, which does what the ROM
  entry does and continues at `($0314)`. The pair loop (20 rows, `cqDrawPair`) is in CQCODE2 (the mirrored block at `$2800`).
- **The colour of a column.** The three colours of a char that are not the background are `$d022` (pattern 01, yellow), `$d023` (10, blue) and **the colour RAM cell of the char column (11)**, so the 40 columns can
  have one colour each: red for most textures, purple for the demons (textures 14-16), and per object type for the items (basic armor green, combat armor cyan, health kit white). The textures are **recoded** for it
  (`generators/charhalf.mjs` `hrRecode`, `!gen hrtextures` in `asm/textures.asm`, so the file on the disk, the expander and every model see the same bytes): the game's orange (10) is pattern 11 and its blue
  (11) is 10; in the health kit (sheet 23, rows 0-7, columns 0-7) the yellow is 11 (white), the orange (its cross) 01 (yellow); in the basic armor (sheet 22, rows 16-23) the yellow is 11 (green); the combat armor (rows 24-31)
  keeps its codes: its blue is 11 (cyan) and its orange is 10 (blue). *Which colour:* the pass (`_cq_present`) stores the cell of each pair from the texture page of its right column (the left's if the right has no wall):
  `cqPgCol`, a table by page / 1K (`hrpgcol`), 24 cycles a pair; an object's pair draw (`cqoDraw`) stores its type's colour (`cqTypeCol`, set by `_drawObject` in `cqObjCol`) over it. **Each buffer has its own cells**:
  the VIC reads the cells 0-39 for buffer 0 and 40-79 for buffer 1 (its VCBASE) and the HUD's rows 80-199, so the pass writes `$d800 + cqCOL` (the column + 0 or 40) directly: nothing is copied, and the old buffer's
  colours are not touched while it is shown. The clash of two textures in one pair is not resolved (the right one wins). Cost: +0.6% of a game frame (105,351 -> 105,983 cycles, `tools/fpstest.mjs`). A texture (or object piece) with **no pixel of the pattern 11** has no colour of its own (`$ff` in `cqPgCol` / `cqTypeCol`, derived from the pixels by the generator: the walls 0-4, the tech column and the acid pool): the pass takes the right column's colour, else the left's, else leaves the cell; `cqoDraw` leaves it too. Keycards: the yellow-bodied one (type 10) is white, the blue-bodied one (11) cyan; the code's "green" card is named GOLD in the messages (`NEED A GOLD KEY`: the name starts one column right of the A, the blank is 6 wide).
- **The 3D view to the HUD** (IRQs 215, 219, 225, 227): **the HUD's rows read VCBASE 80, 120, 160** in both buffers, so the view's colour cells (0-39, 40-79) are not the HUD's. The view's last band (212-215) is let to run
  its 8 lines (`$d011` keeps YSCROLL 4): the character row counter reaches 7 at 219, VCBASE grows by 40, and the next badline is at 220. The IRQ 215 only puts the VIC in the illegal mode (black), so rows 216-227 show
  nothing (their cells are the other buffer's). Buffer 0: VCBASE 0 -> 40 (212-219) -> 80 (220-227: another complete row); the IRQ 227 stores text mode with YSCROLL 4: a badline at 228, the HUD's rows at 228, 236, 244
  (the last is cut by the window's end at 250). Buffer 1 (40 -> 80 at 219) must not complete a second row: the IRQ 219 stores YSCROLL 0 for it (`cqD52`: $78; buffer 0's is $7c: no change), so there is no badline at 220 (the black rows are idle),
  the badline at 224 starts the second row, the IRQ 225 stores YSCROLL 4 and the badline at 228 (the HUD's) splits it; the IRQ 227 gives the text mode. The HUD's text rows are 2-4 of the screen at `$0400` (`hudscr` = row 3, `facestart`, `message1/2`, `cqRowLo`, the exact addresses of the counters in `_print2/3DigitNumToScreen`: a debug
  counter at $047d was in the old range). The IRQ 219 sets the HUD's registers (not timed: its entry is a stub, the body is out of the page of the entries). The IRQs 223 and 227 store `$d011` in the window between two
  lines (cycle 62-69, after the display of the line ends, before cycle ~14 of the next: a store at 77 or later misses the badline at 224 / 228: a row of 8 lines runs on, the HUD is one row low for the frame). The game's
  tick (`cqFrame`) runs in the IRQ 227. (Before: a dummy row at 216-223 equalized VCBASE at 40, so the HUD's first row shared the cells 40-79 with buffer 1's view colours.)
- **The HUD's left side** (HALFRES): `hudscr` is one column left of the row's start, so the weapon's icon is at the left border (column 0), the ammo's digits 1-2, the health 4-7, the face 9-10, the armor 12-15, a blank, and **the key cards at 17-19** (column 20 is the message area: `_eraseMessage` used to wipe the blue card's icon there). `_print2/3DigitNumToScreen` print only at the HUD's counters' exact addresses in the game (a debug counter at $047d would be over the health).
- **A lit switch.** A switch is white while the door it works is open (the end-of-level switch: once it is pressed, `_endLevel`: the frame drawn after the key is the last). `hsSwitch` (`hrwalls.asm`, one compare of the texture a wall) marks the pairs of the columns the switch drew, `cqSwApply` gives them the cell white after the pass and before the objects. `test-switch.mjs`.
- **A door that shuts on a monster** kills it (`_doorKill`, `hrmove.asm`): a monster the shut door blocks with a step of nothing (and the open door does not) stands in the doorway, inside the wall afterwards (a snapshot had one at the end of a door's line, outside every sector: every step towards a wall is refused). The player is pushed out (`hrpush`). `test-doors.mjs`.
- **An object's width** is the whole width W = round(h * k / 8) columns, at least 1 (`texFrameWidthK`: k = 8 5 4 3 2), odd or even; it was twice a half width that came out 0 for a far object, which was not drawn at all. Span: `sx - W/2` .. `+ W`, the texture step `16 / W` (`_getObjectTexIndex`'s log is 5, not 6). A one-column monster is drawn but not "seen" (it does not wake: W >= 2). `test-objfar.mjs`.
- **The jitter of the HUD's top raster.** The `$d011` stores of the IRQs that make the HUD's first badline (228) must land in a window between two lines; the entry jitter of a raster IRQ is 7 cycles here (12-18 for the handler's first instruction: 0-6 to finish the interrupted instruction, 7 for the entry, 3 for the cqJmp; `tools/irqtrace.mjs`, `build/sttrace.mjs` for the line and cycle of a store). With the YSCROLL change in the same store as the mode switch the window was 9 cycles (the first version: the top raster of the HUD was black or garbled in some frames, a pad 2 cycles later broke every frame); **the YSCROLL stores are now in the IRQs 219 and 225, anywhere in their lines, and the IRQ 227 only switches the mode: the window is more than 22 cycles** (complete frames, one screenshot at the entry of the IRQ 251: `build/fullshot.mjs`, `build/sweep3.mjs`; a screenshot at a game-loop hit is taken at a random raster line and shows black rows that are not on the screen).
- **2 MHz.** The IRQ 251 (the bottom border) writes `$d030` = 1 and the IRQ 47 writes 0 (so do `_cq_enter` and `_cq_leave`): the C128's fast mode, in which the VIC shows nothing, only in the lines where there is
  nothing to show. `tools/fpstest.mjs <d64> <img> [seconds]` counts the game's frames in 30 s of emulated time (the monitor's stopwatch counts machine cycles): level 1, god mode, walking a loop, PAL / NTSC:
  6.73 / 6.69 fps at 1 MHz, 9.36 / 8.61 with the 2 MHz border, 9.38 / 8.63 now (the 62-cycle NMI).
- **The common RAM is 1K** (`$d506` = `$04`: zero page, the stack and `$0200-$03ff`; the C128's own setting). What the display shares between the banks is therefore *mirrored*, not common: the block
  **`$2400-$2fff`** (segments CQMIR in HRTAB: `cqTab`, the handlers, `cqIrqStub`, `cqFrame`, `cqTabBoth`; CQCODE2 and CQCODE3 in CQCHAR: the pair loop, `_cq_present`, `cqClearPages`, `cqMeltCol`,
  `cqInit`, `cqoGo`, `cqx_put`; the page-aligned object tables `cqSwap` / `cqMasks` at `$2e00` / `$2f00`) is copied into bank 1 at the same addresses at boot (`cqMirror`, in the common RAM at `$0377`,
  segment CQCOMMON), so the instruction after a write to `$ff00` is the same byte whichever bank it selects, and **an IRQ or NMI runs the copy of its handler in the bank it interrupted** (each bank has its own
  `$fffa` / `$fffe`; `tools/vecspike.mjs` proves it, with a table read from each bank's own RAM and 20,000 CR flips under interrupts, both CIA 2 models). The rules this makes:
  - what both banks *mutate* lives in the bytes of `$0200-$03ff` the KERNAL never touches (`mjs/lowprobe.mjs` traces it over the 'rom' scenario: it uses `$02a2-$02bd`, the vectors `$0314-$0335` and `$0362`
    `$036c` `$0376`; 463 of the 512 bytes are free): the pass's cells `cqH` `cqPLO` `cqPHI` (`$0200`, `$0250`, `$02be`), the buffer variables, `cqSave`, the latches, `cqFaceCol`, `cqOUT`, from `$03b3`
    (the equates at the top of `asm/charhalf.asm`). A byte in the mirrored block is two bytes, one a bank;
  - **self-modifying code that runs in bank 1 is patched after the switch** (`cqoGo`: the entry and the rts patch of the object routine go in through the common bytes `cqoEnt` / `cqoEnd`), and a patch of the
    tables both copies read is made in each (`cqTabBoth`: the `$dd00` bits of `cqTab`);
  - bank 0's code and data are not there when CR selects bank 1: the tick (`cqFrame`) goes to bank 0 and back for `playSoundIrq` (the music), the melt's band loop is the mirrored `cqMeltCol`, the expander
    stores its column through the mirrored `cqx_put`;
  - the machine model (`tools/machine.mjs`) takes RCR's common bit: once a program sets it, bank 1 is what the CPU sees outside the common RAM (the older builds keep the old `$4000` rule).
  Bank 1 is **free at `$0400-$23ff` and `$3000-$3fff`** (12K; the object routines fill the last three band pages, `$f400-$feff`).
- **Tools for the questions this raised**: `tools/stallmeas.mjs` (what a badline and a line of sprite DMA take from the CPU: 42.7 and 4.6 + 2.0 per sprite cycles), `tools/texsheet.mjs` (a page of all the
  textures and the mirror images the game draws), and a spike of a sprite-multiplexed display (`tools/sprspike.mjs`, `sprdraw.mjs`, `sprmodel.mjs`): it works in VICE but plots at 9.1 cycles a pixel against 7.7.
- **The automap** (HALFRES) is drawn in the same bitmap, with the same screen IRQs: **the 8 bits of a char code are a 4x2 array of single-colour pixels** (bits 7-4 the upper pixel row left to right, 3-0 the lower; a pixel is
  2 dots wide and 2 raster lines high), so the view window is 160x80 pixels. `automap` leaves the display (`_cq_leave`) and enters it again (`_setUpScreenForGameplay` = `_cq_enter` and the HUD) with `cqNO` = 16 and `cqCol` = 1:
  `_cq_enter` writes the glyphs of the three character sets of bank 1 from the second half of `cqNib` (`generators/charhalf.mjs` `hrnib`: 16 + n) when `cqNow` (the set they hold) is not `cqNO`, and the colour RAM white, not multicolour
  (colour < 8 makes a cell hires): the NMI-off, interrupt-off start of `_cq_enter` is the one place where the sets (the third is under the I/O) can be rewritten. `cqAmClear` empties the 40 bytes of `cqBack` in the 40 pages,
  `cqAmPlot` (X = x, Y = y) sets a pixel (bit `cqAmBit[(y & 1) * 4 + (x & 3)]` of the code in column `cqBack + x / 4` of the page of band y / 2; the three instructions after the first store of `$ff00` are the same bytes in both banks, like
  every routine of the mirrored block), `cqAmPresent` swaps the buffers, and `drawLine` clips to the 160x80 window and plots with `cqAmPlot`. Leaving it restores `cqNO` = 0, `cqCol` = `$0e`: the 3D view's glyphs are written by the
  next `_cq_enter`. The mirrored block grew by 154 bytes: 136 for `cqCharset`, `cqAmPlot`, `cqAmBit`, `cqAmClear` and 18 for (the second half of `cqNib`, the `ora cqNO` in `cqInitCS`); 108 bytes remain before the page-aligned tables at `$2e00` (the last code byte is at `$2d93`: `cqAmClear` is one unrolled column loop, a `sta page,x` to each of the 40 pages (`hramclear`), shared with `cqClearPages`, and `_cq_clear` is 8 strides of 10 with one register). The automap is drawn again only when it is moved or zoomed, and `cqAmPresent` waits for the frame IRQ's latch of the new buffer (`cqD52`): the old buffer is on the screen until then, and the next clear of it showed (the flicker). `tools/amshot.mjs <d64> <img> <hit> <out.png> [keys]` is a VICE screenshot of it (`AM_EXIT=<hit>` leaves it);
  `test-automap.mjs` (headless: the machine models bank 1) checks the pixels, the arrow at (80, 40), both glyph sets and the colour variable. The other builds keep the 8x8 / big window.
- **Not yet**: the HUD rows (the lines below the view are black: three normal rows at raster 216-239 are planned), 42 bands (the pages run out: 40 + two HUD pages need the common RAM's pages),
  PAL (the tables are for NTSC line numbers; they are the same, the timing is per line), the ROM-off game (the ROM entry costs ~100 cycles an IRQ).
- **Numbers** (profile.mjs): 187,564 cycles per iteration (the 12-row CHARQUAD with objects: 162k): the pair loop is 47k (20 rows x 59 cycles x 40 pairs), the overlay 18k; plus ~45 IRQs a frame.
- **Tests**: `HALFRES=1 CHARQUAD=1 LINWALL=1 node mjs/test-all.mjs`; `test-charquad.mjs frames` reads the pages of bank 1 through the monitor (`> ff00 7e`, `extraMem` with a CR) and compares them with the
  model (`tools/hrcheck.mjs`), the objects' columns are replayed in the emulator with bank 1 modelled (the flat 64K would let the pass's stores land in the game's code). `tools/hrshot.mjs <d64> <img>
  <hit> <out.png>` is a real VICE screenshot at a frame (`-exitscreenshotvicii`). `SCDIAG=1` on any scenario prints the machine's state when it stalls; the launch flag `-jamaction 2` makes a JAM visible.

## The view (HALFRES): 90 degrees, the eye behind a column

The original's view: 32 columns at `sx = 16 x / y` (a shift of 4), so the screen's edges are at x / y = +-1: 45 degrees to each side, 90 in all (the plane one unit out is 2 units wide), and `h = 32768 / y`: a wall flat against the plane is
256 rows tall, 4 times the 64 rows of the view. Going to 80 columns with a shift of 5 (`SLOPE64`, K = 32) and `TALL` (`h = 65536 / y`) had made it 102 degrees. Now it is the original's again:

- **Width.** `sx = floor(40 x / y)`: K = 40 = 32 * 1.25 (log2 1.25 = 0.3219 = $52 of the 8.8, subtracted from the log of y: `_leftShift4ThenDiv` for the objects, `tsFront` of the transform, `hwProj` of the far edge of a window). The view is 90 degrees.
- **Height.** `h = 40960 / y` (1.25 * the original's `32768 / y`, $52 added to the log: `_div128over`; C = 15.32 = $0f52 in `hwLinwInit` and `hwWeCalc`): a wall at the plane is 320 rows tall, 4 times the 80 rows of the view, as in the original. The view is 2:1 (320 x 160
  pixels, against the original's 64 x 64), so the picture is stretched across. A sprite's width is `round(h * k / 4)` (`k` = `texFrameWidthK`: the original's `k / 8` x 2), at most 255. `BV_NEAR` (the reach of the fist) is 41.
- **The eye** is directly behind the column 39 (x = -1, the left one of the two in the middle), so the view is a column's half off centre. Column x has its centre at s = x + 1 in units of columns per x / y, and a wall's boundary is the column where that centre
  passes its far vertex: `b = floor(s)`. The transform makes it with the one's complement for the negative side (-m - 1). The ray of the column c (0..79) is slope (c - 39) / 40: `M = c - 39` (`BV_EYE` = 39), `denom = 5 dx / 8 - (dy * M >> 8) << 2`,
  `numer = (y1 * M >> 8) << 2 - 5 x1 / 8`, the steps `dy >> 6` and `y1 >> 6`. The object at the centre of the view, what a shot, a punch or a door takes, is in the column 39 (`hsAtCenter`, `dob_c6`, `testFilled(0)` in `vicdoom.asm`).
- **Measured** over the level-1 walk (944 frames, 7572 walls; `tools/errstat.mjs`): the transform's wall ends are `b = 39.96 * X/Y - 0.50` with a mean distance of 0.262 columns from the line (ideal rounding is 0.262); the ray test's are the same
  line, and 4 walls of 7572 have a column the ray test calls past the end (before: one in four, and the ray test half a column left of the transform). 97% of the ends are on the ideal column.

**An object's columns are its own, not its sector's span** (`_drawObject`, HALFRES). An object stands in the sector beyond a portal but may be wider than the aperture and close: a user's snapshot (level 3) had a demon 5 units wide across a diagonal portal from the player, and its left 5 of 16 texture columns were cut at the portal's edge. Now its extent is leftX = sx - W / 2 (16 bits: W is up to 255, leftX down to -191; the byte version wrapped, and an object with leftX + W over 127 was not drawn at all: anything nearer than about 1.5 units) to leftX + W, clipped to the screen. In a column the walls have taken (`cqH` not 0) it is drawn if it is nearer (`cqH < hc`), as before, so a nearer wall still hides it; in a column nothing has taken it is drawn only inside the span (outside it is what a sibling portal's sector has yet to draw). `test-objclip.mjs` has the cases.

## Two hangs of a frame
- **`log2(0)`** looped for ever (the shift-up loop never meets a 1). It returns -16.0 (`$f000`, below the log of any 8.8 value: `div88(a, 0)` and the like overflow to 0, `div128over(0)` too) from the path of 1 <= x < 128, which
  has done the first shift already: 6 cycles there (12 of the 85 calls a frame: 71 cycles of 138,000), none for the others. `build/log2cost.mjs` counts them.
- **The root cause of the one a user met** (level 4, door, `build/hangstack.mjs` and `replayhang.mjs` on a bsave): sector 15's list of objects was `8 9 9 9 ...` (object 9's next was 9) and object 9 was also in sector 17's, so
  the renderer's collection of a sector's objects (8 slots: `_objX` `_objY` `_sorted`) ran past its arrays, `_sorted` held garbage, an object's depth read as 0 and `_div128over` hung. **`_removeObjectFromSector` of an object that is in no
  list (`objSec` = $ff after `takeObjectOut`) applied its stale prev / next pointers** (`next->prev = o->prev`, `prev->next = o->next`): the imps' fireball slot (object 47) is taken out when it explodes and moved into the
  shooter's sector at the next shot (`moveObjectToSector` removes first), and the neighbours it had were relinked over what had been added since. The original's routine (src/mapAsm.s) is the same, without a check: it now returns when `objSec` has bit 7 (2 cycles a call). `test-objlists.mjs` moves and takes out objects that are out of the world too: it fails on the earlier build, in the second hundred operations.

## The walls by hand (HALFRES): `asm/hrwalls.asm`, and the sectors' edges as flat arrays

`drawSpans`, `ffeis`, `drawDoor` and `drawWall` are written by hand from `src/display_geometry.c` (the cc65 versions stay in `display_geometry.asm` for the other builds). The numbers are the old code's: the render of 104 scenes (`tools/scenedump.mjs`, `tools/scenereplay.mjs`, `tools/scenecmp.mjs`) is identical, cell for cell, to the old code's, with the game state pinned (the enemies are made static barrels, the pose, the previous position and `_frame` are poked).

- **The data.** The level files keep a sector's vertices and edges 8 bytes a sector (`secVerts`, `secEdges`: sector * 8 + local index: 54 sectors do not fit one page). `_mapConvert` (mapAsm.asm, called after the level's file is loaded) makes them flat, struct-of-arrays, one entry per (sector, local edge) slot, in the same 1024 bytes: `slotVert`, `slotEdge`, `slotOther` (the sector across the edge, $ff for a wall) of 264 entries each (the 9 levels have 95..258 slots: more than a byte), and `secBaseLo/Hi` (a sector's first slot). The walk reads them as `lda slotEdge,y` / `lda slotOther,y` with Y the local index, which is also the index of the transformed vertices: the two loads' operands are set to the sector's first slot once a sector. `getEdgeIndex`, `getVertexIndex` and `getSectorVertexXY` remain, as thin wrappers, for the callers that are not hot (the enemies, the collision, the automap).
- **Types.** A screen x is a signed byte (the span's columns -40..40, a vertex's -64..63: any difference is within +-104, so `sbc` and its N flag is the signed compare); in the wall loop a column is the byte x + 40 (0..80), so `filled,x`, `cqH,x` index it directly; edges, sectors, local indices are bytes; the transformed vertices and the ray's numbers (numer, denom, and their steps dy >> 5) are 16-bit; the texture coordinate U is 8.8 in 16 bits, t a byte; the height line is 8.16 in 24 bits. `ffeis` reads one depth class per vertex (`xfvertCls`: 0 behind the camera, 1 on its plane, 2 in front) instead of a 16-bit compare of its y.
- **The texture column** (`TEXINT`): U is exact at an anchor every 4 columns and a straight line between; in the last interval the next anchor is past the wall's far end (numer >= denom, t >= 1), and the
  U there was clamped at t = 255, a line too flat: the last columns came out a texture column short, and the columns drawn beyond the end (a wall runs on to the column of its far vertex, so that no column is
  left empty: `hwBeyond`) held that lagging U, so the last texture column took 3-4 screen columns where the others took 1-2 (a user's snapshot, test-charquad pose 4). Now an anchor past the end switches the wall to
  the exact U in every column (`hwTexNext`; the same in display_geometry.asm). **A span's columns are the wall's.** The span [curX, nextX) comes from the vertices' screen columns (`xfvertScreenX`, shared by the two edges at a vertex, so neighbouring walls split the columns exactly at it); every column in it is drawn and TAKEN, with the values clamped at the wall's end when its ray (numer >= denom) meets the line past the far vertex (the end height, the exact last texture column: `hwBeyond`). Nothing is left free and there is no "not taken" state: a column is taken when its height in `cqH` is not 0, and `filled` is the same array (HALFRES). Measured over the level-1 walk (944 frames, 8100 walls): the transform's boundary is on average 0.32 columns from the geometry (ideal rounding is 0.25; 20% of the ends are one column off), the ray test's is 0.60 (biased half a column left: the ray's centre is (x + 1.5) / 32, the transform's scale is 31.35); a clamped column occurs at a third of the walls, rarely two. The tests test-charquad poses 4 and 5 accept that (two screen columns on the last texture column; column 34 of pose 5 is the near wall's, its far vertex is at 34.6). Not through
  `_dwHole` (the next edge starting where this one did): that moved the start of every edge after a wall that ran past its end, and columns of the sectors beyond stayed empty. Over the level-1 walk (971 frames, the
  fpstest loop) no frame has a column without a wall, and the stored texture column is the exact one in 86% of the columns, the other 14% off by one: the line between two anchors.
- **The column loop** does no calls in the steady state: the line steps in place, and the column's cells (`cqH`, which is also the column's taken mark, and the texture pointer) are stored inline, what `drawColumn` does.
- **Measured** (the same 104 scenes replayed in the emulator, the render only): the wall code 52,621 -> 33,851 cycles a frame; the whole render 133,834 -> 110,610 (-17.4%). `tools/scenehot.mjs` attributes the cycles to routines.

**A span the sector behind a portal does not start at (`hsFfX`, in `CQCODE`).** The span a portal hands on can begin one column left of where the sector behind it does: the wall edge before the portal drew nothing for its last column (its ray misses it: `_dwHole`), and that column went on to the portal. `ffeis` (`hsFfO`) wants an edge that starts at or left of the span's first column, found none, and dropped the whole sector: a user's snapshot (level 4, sector 10 looking through an alcove into the rooms beyond) had 14 columns with no wall. When no edge covers the column, `hsFfX` takes the edge that faces the camera (sx2 > sx1, not both ends behind it) and starts furthest left of those right of the column; the walk starts with it at the span's column. The pose is a test (`test-charquad.mjs pose`, reached through the game's own level path: the level-1 harness cannot make it).

**The wall loop in blocks of four columns (`dwFast`).** The steady loop of `drawWall` stepped the ray's numer and denom a column at a time (two 16-bit adds, the test for a denom that is not positive and the compare for the
far end: about 75 cycles a column) only to find out when the wall ends. The texture coordinate already works from anchors four columns apart (`hwTexNext`), and the numbers are linear in the column, so when the anchor is
inside the wall and the base is too (numer < denom at both, the denoms positive, neither of the two sums that make the anchor wrapped in 16 bits) every column between is inside, by linearity, and needs no ray numbers: the
block's first three columns are drawn straight away (unrolled, the column in X: no per-column flag tests, the count set once at the fourth), and the fourth, the anchor's own column, gets the anchor's numbers (`dwTn`, `dwTd` are still the anchor's: nothing
in the block touches them), its exact U (no step of U, no flag tests, no `hwTexCol`: it makes the next anchor itself), and if it is not drawn the count is left at 4 for the next one that is. The texture coordinate's rules (an anchor reached exactly, columns that went by unseen) and the exact stepping afterwards (past the wall's end, in a wall with no anchors,
a jamb, a wall whose base is already beyond) are what they were: the old loop is still there and runs whenever `dwFast` is 0. Besides: `4 * nstep` and `4 * dstep` are made once a wall (`dwNst4`, `dwDst4`), the 8x8
multiplier is set up with the wall's length once a wall (its product is symmetric, tested over every pair used), `_div88` is inlined into `hwTexU`, the page and the column's offset are ORed (pages are 1K: multiples of 4, the
offsets 0..3), and `_exp2_24` shifts whole bytes first. the end height of a wall (`hwWe`) is made at the first column past its far end instead of for every wall (`hwWeCalc`). 137,183 -> 125,502 cycles a frame on the walk of level 1 (in VICE, PAL, the walk of tools/fpstest.mjs: 107,162 -> 98,953, 9.19 -> 9.96 frames a second; headless: `tools/geoprof.mjs`, with the routines by module and label; `GEO`/`MODS` select), the wall loop 30.6k -> about 21k.
`tools/wallcompare.mjs <ref d64> <ref img> <new d64> <new img> [level] [stepFrames] [angleStep]` compares two builds column for column (cqH, cqPLO, cqPHI, filled) over many poses: the walk's positions, with `GRID=1` also a
few points in every sector of the level (inside it: the map's coordinates wrap at 256), every few of the 64 angles, the machine put back to the same state before each: tens of thousands of frames of levels 1-4, none differing.
Where the rest of the geometry goes (a frame is about 128k cycles): the pass and the pair routines 51%, the wall loop 18%, the sector transform with its projections 6% (about 800 cycles a vertex, 10 vertices a frame of which
8 are read by the walk: a lazy projection would save 600 cycles and cost 250), the logs and exps 13% (80 `log2` and 37 `exp2` a frame, mostly the texture anchors), the objects 7%, the player's push-out 5%.

**The vertex transform in one pass.** `_transformSectorToScreenSpace` made two passes over a sector's vertices (one multiplier setup each, a `jsr` for each of the four products, the partial sums through
`xfvert*`). Now one pass with the products inline: v * m = floor((v + m)^2 / 4) - floor((v - m)^2 / 4) from two entries of `square2` (floor((j - 255)^2 / 4)) at the index (v ^ $80) + 127 + m and + 127 - m. The arguments
v + m and v - m are signed, so there is no sign fix (sintab stays within +-127: the indexes stay in 0..509). The operands' low bytes are set once a frame in `_preTransformSectors`; the sums are the same modulo 2^16.
The division skips `exp2` when the log difference says the quotient clamps (64 or over). 125,502 -> 122,929 cycles a frame (the transform 8,269 -> 5,598), +275 bytes. Checked against the build before it,
column for column (`tools/wallcompare.mjs`, `GRID=1`): levels 1-6, about 206,000 frames, none differing. Measuring tools (`mjs/tools/`): `xfstat.mjs` (sector pops, vertices, depth classes), `zpgain.mjs` (what
zero-page addressing would save, by variable), `irqzp.mjs` (the zero page the interrupts touch), `pairrows.mjs` (the rows of the pair loop that are not blank), `mzpspike.mjs` (the MMU's page-0 pointer in VICE x128:
the pages are exchanged, the port at $00/$01 is not remapped, and writes to it also store a stray byte in the mapped page's bytes 0 and 1). `tools/mklbl.mjs` writes only the names that are addresses
(a label, an equate of `_equates.asm` or of a ZEROPAGE chunk: `build/img/addrs.json`), not the constants.

## Half-wall windows (HALFRES): the design, and what is built

A **window** is a wall whose middle half (|d| < h/2 of the wall's half-height h, in pixel rows from the horizon) is an opening onto another room; the top and bottom quarters are a wall face. The view is mirrored about the horizon, so
the window is symmetric and the existing pair loop (`cqDrawPair`, 20 row pairs, the top page at `R-1-k`, the bottom at `R+k`, k = 0 at the horizon) draws its parts by rows.

**The map.** A window is three sectors: the near room A, a narrow *windowsill* sector S (four vertices: a rectangle, the window's thickness), and the far room B. A's edge `face` and B's edge `far` are NORMAL-type edges with the property bits
(`EDGE_PROP_MASK` $38) = 1 (`edgeTex & $f8 == $08`; the texture index is the low 3 bits as for any wall, the type bits $c0 are 00; $80 is the jamb and is not free); S's other two edges are walls. Both edges are windows: seen from B the far edge is the
face. S is never entered: the face blocks movement (collision), not sight, shots or fireballs. The test level is `mjs/levels-src/e1m0.mjs` (`TESTLEVEL=1`; `tools/mklevel.mjs` turns a description into `asm/levels/e1m0.asm` and checks it).

**Geometry that makes it cheap.** S is a rectangle, so the far edge is the face edge translated by S's side vector s: the far vertices' camera coordinates are the face vertices' plus a constant T = 2 (s_x cos - s_y sin, s_x sin + s_y cos) (bit for bit what
transforming them would give: the sums are modulo 2^16). The two edges are parallel, so along every ray the far depth is a constant multiple of the face depth and the far height is the face height divided by it.

**The face texture.** The face is a wall of its own texture, number `CQ_WINTEX` (34): a copy of texture 1 with the rows 8 .. 23 (the middle half) black, made by the boot expander into bank 1's own RAM (page $0800: the common RAM is 1K, so bank 1's
$0400-$23ff and $3000-$3fff are free) and given texture 1's colour in `cqPgCol` (now a table by page / 1K from $00). Real window textures would be made like it; the black is what blanks the sill region when a pair is written from the far view's end on (no row of the
face's opening has to be blanked separately).

**The walk.** At a window edge (`edgeTex & $f8 == $08`, a portal to S), `hsWindow`: (1) the far edge is projected (the far vertices and their screen columns: P) and its height line stepped over F ∩ P (`hwFarLoop`, in `hsDrawWall`'s mode `dwFarOnly`): a column with a
far height is seen through (T0 .. T1), and each pair of columns that has one gets `cqREa` = the larger of its far opening's rows, (height + 3) >> 2 (the first sweep draws those rows of it, `cqDrawPairW`; `_drawSpans` puts $ff ("not a window's pair") back in all of them after a frame with a
window); (2) the face outside T0 .. T1 ([curX, T0) and [T1, nextX); the whole span if nothing is seen through) is an ordinary wall of the window texture (`dwWin`), with fast blocks, taking its columns: a column of the face alone is a wall (`cqH` is the height of the solid
object on the horizon there: its own); (3) the columns T0 .. T1 are not touched: the sector beyond takes them (pushed with that span); (4) the window goes into the transparent-object queue (back to front: the window is drawn after the objects behind it and before
its parent's) with what the pass needs: T0, T1, the edge and its transformed vertices (`wnV0` ..: the sectors after it transform over the slots).

**The pass.** At the window's queue entry (`hsWinDraw`, bank 0) the wall's own setup runs again on the face over T0 .. T1 (`dwLayer` 2, the window texture): the same height line and texture mapping as a wall, its steady path and its fast blocks (`hwLblkD`, the anchor's
column `hwLsync`), with one difference, the store (`hwStoreL`): a column takes the face where it is at least as tall as what `cqH` holds there (the far content is lower; a nearer wall or object is taller and keeps the column), into its pair's scratch (`cqH1`, `cqTCA` or
`cqH2`, `cqTCB`; the other column of the pair is loaded from the ordinary arrays), and the pair under way is drawn when another starts (`hwdFlush`) and after the last. `cqH`, `cqPLO`, `cqPHI` are not changed, and no array holds the face. The draw is one call of the pair's rows
through `cqoGo` (bank 1; the rows run from the outermost in, so it goes in at the first row and an rts is patched over the first byte of the row before the lowest one to draw: the row S - 1; none when S = 0) from the smaller of `cqREa` (where the first sweep stopped) and the face columns' opening rows (`kn` = h >> 2) to 19: the black middle of the texture blanks what the far view left. A pair with a column
of the face alone and one seen through is written twice (the first sweep, the pass: the face alone's cells get the same pixels). The colour cell of a window pair is the face's. The boundaries are cells: no pixel mask (it looks fine without). The transparent objects drawn before the
window's entry of the queue (the ones behind it: `wnClip`, set for the frame by `_drawTransparentObjects` and cleared at the entry) end their rows at the pair's `cqREa` (`cqoDraw`), so no cell of a far object is written in a row the face covers. The wall's texture
mapping is the wall's (exact every fourth drawn column, a line between): the through part's line starts at T0, so its texture columns can differ by one from a line that starts at the span's edge (as for any wall clipped by another). `test-window.mjs`, `tools/winsweep.mjs` and
`tools/winhash.mjs` (the picture at many poses, hashed: two builds with `NOOBJ=1` compare pixel for pixel: the objects move differently when the code's size changes).

**The rows of a pair, and what a buffer holds.** The pair loop runs from the outermost row (floor and ceiling) in to the horizon (the rows are independent), so drawing the rows 0 .. m-1 is a late entry (`cqdp<m>`, a jmp) and needs no patch; only a range that stops short of the horizon (the face pass) needs an rts over the first byte of the row before its lowest one, and `cqoGo` does that. The first sweep calls `cqDrawPairW` (bank 1's own RAM, `generators/charhalf.mjs` hrPairxImage) with Y = the pair's cell: a window's pair (`cqREa` < 21) draws the rows 0 .. `cqREa` - 1; any other pair draws the rows its walls fill, `cqRows[h]` of the taller column (a 256-byte table of bank 1 made at boot from the stride rows themselves: the outermost nonblank row + 1), and the rows the buffer held from its last frame, `cqFnb[cell]` (80 bytes in bank 1, by the cell: the pair's column + 0 or 40): the rows beyond both are empty already. `cqFnb` is then set to what this frame leaves in the pair; an object's draw (`cqoGo`), a window's pair and the face pass make it all 20 rows; a clear of the pages (`cqClr`, the same loop) makes it 0. `tools/seqhash.mjs` (a run of frames at poses of the test level, hashes of the pages after each; `FULL=20` forces every pair to draw all rows: the oracle on the same build; `FULL=0` must differ) and `test-pairrange.mjs` test it. **The pair routine** `cqDrawPairW` (bank 1, $b050, 172 bytes): a pair with a column of a height that fills every row (h >= `TALL`, 39) goes straight into the pair loop after setting `cqFnb` to 80 (about 24 cycles in all). Any other pair takes the larger of its columns' `cqRows` (two lookups), a window's pair (`cqWin`, `cqREa` 0..20) `4 * cqREa` instead, and the larger of that and `cqFnb`. **Offsets, not counts:** `cqRows` and `cqFnb` hold 4 * the rows, which is the offset of the entry in a table of 4-byte `jmp` entries right after a self-modified `bpl` (always taken: the offsets are < 128 and the flags say plus), so the max and min work on offsets, the dispatch is `sta br+1` / `bpl` / `jmp` (10 cycles, against 19 for a table of addresses patched into a `jmp`), an empty pair is a bare `rts` (entry 0), and the table is one page (the build checks: a branch across a page takes a cycle more). A window's pair dispatches exactly `4 * cqREa` rows (its face pass writes the rest) and leaves `cqFnb` full; a value above 20 (a far opening that fills every row) is taken for any other pair's. **Measured in the real game** (`tools/bench.mjs` in VICE: the 72 recorded scenes of levels 1-9; `FNB=0` is the build option that draws every pair whole, for this comparison): mean 104,840 -> 100,357 cycles a frame (-4.3%); 32 scenes are 1-35% faster (the open views, -0.9k to -39k), 40 are 0.3-1.5% slower (the ordinary tall-wall views, +0.3k to +1.4k: every pair draws all its rows and pays for the test). The two versions before the offsets gave -2.3% (40 scenes +3%) and -3.7% (40 scenes +1.0 to +1.9%).

**Built so far** (committed): the test level; `cqDrawPairW` (and, before it, ranges by `cqDrawPairX` / `cqDrawPairR`), tested by `test-pairrange.mjs`;
`tools/pageshot.mjs` (a pose of the player, the 80x80 view as a PNG, no VICE) and `wallcompare.mjs PAGES=1` (pages compared). The window edges are still plain portals. The mirrored block (`$2400`-`$2fff`) has 16 bytes free, common RAM 8 bytes + the
per-pair array at `$0336`: anything new for bank 1 goes in bank 1's own RAM (the free bytes of `$b000` 42, the object image's 116) or in bank 0.

**Known, not a bug: the texture column of a wall depends on the objects in front of it.** The wall's texture coordinate is exact every fourth drawn column and a straight line between (`hwTexNext`). A column an object or a nearer wall already
filled is stepped over and not drawn, and the next column that is drawn becomes the anchor, so where an object stands moves the anchors along the wall and the columns between them are rounded to a texture column one off, now and then (at a
pose of the test level, with the player still: 2 of 52 wall columns differ between a render with the objects and one without; `mjs/build/anchortest.mjs`). It is the same rounding the build before had; neither picture is wrong. A fix would put the
anchors on a fixed screen-column phase (an anchor on a filled column is computed but not drawn: one division, ~690 cycles, only then), which changes some texture columns in every level and the baselines of the exactness tests.

**Built since, for the windows:** the window edge in the walk (`hsWindow`: the far edge from the face's vertices plus the windowsill's side vector, its heights from the wall setup in a heights-only mode `dwFarOnly`, the face a wall of the window texture beside the columns seen through, the
sector beyond pushed with the columns seen through), the window pass in the transparent-object queue (`hsWinDraw`: the face's setup again over the columns seen through, each column into its pair, the pair's rows through `cqoGo`), the face blocking the player and the monsters but not fireballs
(`hrpush`, `hrmove`), `tools/winsweep.mjs` (many poses of the test level: crashes, stalls, `CHECK=2`: the columns outside a window are the pixels of a render with the window drawn as a wall, `CHECK=3`: the processor port and chip B's cells),
`test-window.mjs`, `WINDOWS=0` (the window edges are plain portals: to bisect a glitch). Not built: the pixel-accurate mask at the two boundaries (the rows are cells: a pixel row of the far content can show in the sill), the floor and ceiling colour lines.

## The player's collision by hand (HALFRES): `asm/hrpush.asm`

`push_out` keeps the player a disc of radius 2 map units (512 raw; 256 raw = one unit) outside every solid edge: a wall's face pushes along its normal, its end (a vertex, when the player is beside the wall's end) pushes radially, so the player slides along a wall he walks into at an angle and stops in a corner he cannot slide out of. The old version (the cc65 output of `src/vicdoom.c`) took each edge's length with a 24-bit square root, did its products through the C runtime and divided twice (24 / 16 bits) for each push, and walked all of it again after each push: 8,800 cycles a frame with nothing near, 20,000-32,000 near walls, 95,000 in a corner. The new one is written from the maths up:

- **Cheap reject first.** The vertices of the player's sector get an outcode against a box of two units each way round the player (Cohen-Sutherland: left / right / below / above, one byte a vertex); an edge whose two vertices are out on the same side is skipped. An open portal that survives puts the sector across it in the queue (as before), a wall (a solid edge, or a closed door) is kept.
- **The exact cross product, no length.** H = px*ey - py*ex (24 bits; px, py the player from the edge's start, ex, ey the edge's vector, all exact) is the signed distance times the edge's length. "Within 2 units of the line" is H < 512 * len; the length is not computed, an over-estimate (max + 7/16 min + 3, a byte, got when the wall is kept) rejects nearly every wall alone.
- **For a wall that is close, the logs.** The renderer's log2 / exp2 tables (8.8, 0.3%): len = hypot from the logs of |ex|, |ey| (`hyptab`: 192 bytes, log2(1 + r^2)/2); distance = exp2(log2|H| - log2 len); the normal's components = exp2(log2|e.| - log2 len) (s.7); the push is (516 - distance) * normal, two 16 x 8 multiplies. No square root, no division. The distance comes from the exact H, so the unit normal's 0.4% error only turns the push's direction, by a few raw units at most.
- **Beside an end,** the same with the vector from the vertex: both parts under 512, the radius from their logs, the push along it. Along the edge is a compare of logs: dist < len^2 * 256 is log2(dist >> 8) < 2 log2 len.
- **Relaxed round-robin.** The walls are looked at in turn until each has been seen satisfied since the last push (a push is exact, so the pusher counts): one wall costs one look, a corner two or three. After 20 looks (two walls closer than the radii allow) the last position stays. The old code solved each wall once, in order, and could leave him inside a wall.
- **Doorway jambs.** A wall's end next to an open portal (a jamb) is a pillar of radius 384 (touch) / 388 (rest), not 512 / 516: the doorway of level 1 is 3.61 units (924 raw) between a jamb and a wall's face that meets it at a right angle, and 516 + 388 fits where 516 + 516 does not (found by a recorded position of the game, tests/pushcases.json 'gate': the relaxation could not settle, took the 20 looks and put the player back, so he could not walk through). Every other wall end keeps 512 / 516: the push from a corner's vertex lies on one ray, so a player pushed into a corner comes to rest at one place (without it the two walls' projections alternate: a 0.4-unit jitter). At a jamb, when the old position and the new one are on opposite sides of the vertex (a step of up to 508 raw can land just past the end, and the radial push would then throw the player across it) he stays where he was.
- **Not kept from the old code:** an open portal's two ends were pushed from too (tools show that in the 8 levels every portal end is also the end of a solid wall, which pushes anyway), the debug counters printed on the screen, and that each wall was solved only once.

Tested off the machine by `tools/pushtest.mjs` (580 recorded cases, `tests/pushcases.json`, built from the real maps by its `gen`): walking into a long wall at six angles from nearly along it to nearly head on (the player must glide at the speed the wall's tangent leaves, no wall crossed, no stall), into inside corners of rooms, past the jamb of a doorway, through an open portal (the sector changes), against the same door shut (it must not), the narrow doorways walked straight through (gate: 4 cases), and 48 random walks of 400 frames over the levels; each frame checks that the player is inside the polygon of the sector he says he is in and how close he is to every solid wall of it and of the sectors its open portals lead to. `tools/pushrig.mjs` runs the build's own `_push_out` in the 6502 emulator from a memory dump (cycle counts of the emulator; VICE's are about 1.38 times those: the VIC steals cycles), `tools/pushpatch.mjs` assembles the module alone into a dump for a quick edit loop (`PATCH=1`), `tools/pushprof.mjs` shows where its cycles go.

| | old | new |
|---|---:|---:|
| cycles a frame, the cases (mean) | 20,200 (slides) .. 31,100 (corners) | 3,800 .. 8,600 |
| cycles a frame, worst | 106,900 | 31,100 |
| frames closer than 1.9 units to a wall (random walks, 19,200 frames) | 102 | 0 |
| frames outside the sector's polygon | 145 | 0 |
| a slide's speed along the wall (ratio to the free motion) | 1.000 | 1.000 (worst 0.959) |
| the player's closest approach | 1.395 units | 1.988 units |

## The objects' collision by hand (HALFRES): `asm/hrmove.asm`

`try_move` (src/p_enemy.c) says where an object would be after a step: the sector it ends up in, or $ff when the step runs into a wall. It is called by `P_TryMove` for a monster's chase step (`P_Move`) and for each fireball every frame (`A_Fly`), so a room of awake monsters runs it several times a frame. The cc65 version called a getter for every vertex, edge, length and neighbour of every edge of the sector, and did its 16-bit sums through the C runtime: 6,000 cycles a call, of which less than a third was the multiplies.

The new one is the same algorithm, test for test, and gives the same answer in every case: `tools/movetest.mjs` plays 192,360 steps (random points of every sector of levels 1-8 and points 0..1.5 units off each edge, the monsters' steps (speed 2..12 times the 8 directions) and free ones up to 2 units, 20% of the cases with half of the doors shut) from the cc65 code (`tests/oldmove.asm`, assembled over a dump of the build's memory as `tools/pushpatch.mjs` does for the player) and from `asm/hrmove.asm` and compares the results. The old code's `fastMultiply16x8` is not exact (it does not carry out of the low byte: up to one more than the product's bits 8..23), and it decides borderline cases, so the new code uses the same routine; an exact product changes 2.6% of these (mostly steps along a wall) and was not taken.

- **No getters.** The sector's vertex, edge and "sector across" arrays are read through three pointers; an edge's end is the next edge's start (carried over).
- **The cheap test first.** The old order was: the step goes towards the edge (two products), then the new position is within a unit of its line (two more), then the extents. The tests are ANDed, so the height test (`height < len`) goes first and the step test only for the edges within a unit (about 16% of the edges): the two products per edge for the others are saved.
- **Zero multipliers.** A product by 0 is 0 (checked: the routine returns exactly 0), and 66% of the edges of the levels are axis-aligned (`ex` or `ey` is 0): their other product is skipped. A setup is done where a product is, the stages no longer rely on the multiplier left by the one before.
- **Measured** (emulator cycles a call, the 192,360 steps, whose points are biased to the edges: more edges are close than for a monster in the middle of a room): 5,998 -> 2,362 (-60.6%); VICE's are about 1.38 times those. The code is 619 bytes (the cc65 version 706 and 24 bytes of static locals).
- **What a faster test does not change:** the old code has no radius: an object is a point, with a margin of a unit in front of the edges it walks towards; the first open portal that matches ends the walk, a wall seen earlier does not; the extents of a portal are those of the edge, those of a wall a little more. All as before.

## Code under the KERNAL ROM (HALFRES): the placement engine

The main RAM area (`$3700-$97ff`) was full: the game's code, 22K, left a hundred bytes. The C128's RAM under the KERNAL ROM (`$c000-$cfff` and `$e000-$feff` of bank 0: 4K and 7.75K) is free whenever the ROM is not mapped, and the game
mode (CR `$3e`, from `_cq_enter` to `_cq_leave`) never maps it. Code that runs only there can live under the ROM. Code that runs in the KERNAL mode (the menus, the summary screens, the file loads) cannot: the ROM is what the CPU
sees at those addresses then.

* **The memory map** (`layout/merged.cfg`) has two areas, `HIGHA` (`$c000`, file `phigha`) and `HIGHB` (`$e000`, file `phighb`), with the segments `HCODEA` and `HCODEB`. The boot (`cqLoadHigh`, `asm/charhalf.asm`) loads the
  files into bank 0 with the KERNAL's LOAD, which stores into the RAM under its ROM. Without code placed the files are a byte long.
* **The engine** is in lest's layout library (`vendor/lest/tools/layout/place.mjs`): `planPlacement` packs pieces (a module's CODE chunk, or one `.proc` of a compiled module) into regions, biggest first into the first region
  they are allowed in that has room; `applyPlacement` moves the lines. The constraints are the `allow` lists. `link.mjs` builds the pieces from `layout/place.json` (`modules`, `procs`) and sizes them from the unmodified link.
  HALFRES builds only; `PLACE=0` turns it off, `PLACEFILE=` takes another plan, `BUILD_VARIANT=name` builds into `build/name/` beside the other build.
* **The constraints** are derived from evidence and from what the code can reach, not typed in. The headless machine records per address whether the CPU ran there with the ROM mapped or in the game mode (`MODETRACE=file`);
  `tools/placeplan.mjs` makes the pieces of the build (`.proc` blocks, or whole modules) and builds the graph of what refers to what (`jsr`, `jmp`, `#<`, `!word`, and every data label: a variable in a placed chunk reads as ROM too).
  A piece is pinned when it ran with the ROM mapped, when it was never seen in the game mode (its mode is unknown: the summary screen, before the end-of-level test existed, was one such), or when something pinned can reach it.
  The other roots are the code segments that run in the KERNAL mode or in either (`romSegments` of `place.json`: the start-up, the low code, the boot and the mode switches) and the code of a module outside its
  procedures when the module ran with the ROM mapped. The game-mode segments are the ones `CQCODE2`, `CQCODE3` and `CQCODEG`. The dispatcher `_main` (the menu loop and the game loop in one function) is not followed: its
  callees are decided by the trace, and `_main`'s own order was checked: the placed ones are called between `_setUpScreenForGameplay` and `_cq_leave`. What is left, that ran in the game mode, may be placed. To redo it:
  `BUILD_VARIANT=trace PLACE=0 MODETRACE=build/trace/modetrace.bin HEADLESS=1 ... node mjs/test-all.mjs`, then `BUILD_VARIANT=trace node mjs/tools/placeplan.mjs build/trace/modetrace.bin`.
* **The checks**: the headless machine throws if the CPU runs at `$c000-$feff` with the ROM mapped (it used to treat such addresses as KERNAL calls and return from them), and with `STRICTROM=1` if it reads there; the real-VICE
  suite has the real ROM. The first plan passed both suites and crashed at the second level of a real game: its test for the end of a level poked the level change and skipped the summary screen, which called a placed
  runtime routine (`shlax1`) in the KERNAL mode. `test-summary.mjs` now lets the level end as the game does (the melt, the summary screen); it fails on that plan with the crash. The trace is evidence, not proof: a path no test
  takes (the victory screen, the help screens) is covered only by the rule that code never seen in the game mode is pinned with what it reaches. `placeplan.mjs` prints every piece with why it stays or goes, for review.

What the old segments still do: the fixed-address areas (zero page, the stack code, the common RAM, the tables and the code both RAM banks run, the data files) are the memory map's; what the layout engine places freely
(the zero-page promotion, the overlay of the static frames, and now the code) is not named in it any more.

The result (the HALFRES build, `layout/place.json` as the planner made it: 64 pieces, 16 whole modules and 48 procedures): the main RAM area has 9,567 bytes free (it had 1), `HCODEA` holds 1,971 of 4,096 bytes and `HCODEB` 7,536 of 7,936; the two files are 1.9K and 7.4K on the disk. The game's speed is not touched (the code is the same, in other RAM: 107,162 cycles a frame in VICE against 107,184 with nothing placed, PAL, the walk of tools/fpstest.mjs).

## What the enemies see: `P_CheckSight`

The original's `P_CheckSight` is not a line of sight: an enemy sees the player when it is in the player's sector, when the renderer drew it this frame (`MF_WASSEENTHISFRAME`), or when it is close (its timeout under 10 and the distance under 10, or the distance under 3). The close cases went through walls: an imp behind a door, within the melee range of 4, clawed a player standing in front of it, every other frame (a user's snapshot, level 4). The close cases count now only when the actor's sector is next to the player's: an edge of it leads there and is not a closed door (the type bits `$40` of the edge's texture byte, `doorStatus`'s low nibble not 0: the same test as the portal walk). `cqCheckNear` (`asm/charhalf.asm`, `CQCODE`) is the tail of the HALFRES `_P_CheckSight`; `test-sight.mjs` checks every pair of the level's sectors, the doors shut and open, against a model made from the level data (15,376 cases).

## One build for the logic

The game's logic is the same in every build; the build options (`BIGVIEW`, `LINWALL`, `CHARQUAD`, `HALFRES`, ...) choose only how the view is generated and shown. `asm/hrpush.asm` (the player's push-out) and `asm/hrmove.asm` (the objects' `try_move`) are assembled in every build, the cc65 push-out, the old overlap test, the cc65 `try_move` and the old automap walk are gone, and the map is the flat slot arrays everywhere (`secSlots`, `_mapConvert`). The getters (`getEdgeIndex`, ...) remain, over the slots, for the display code of the builds without `HALFRES`.

Since the old physics is gone, the scenario baselines (recorded from the original game) are compared with the variables the new physics changes on purpose skipped (`tests/changed.json`, and `tests/changed-charquad.json`, now read by every build); `test-all` passes for the default, `CHARQUAD=1 LINWALL=1` and `HALFRES=1 CHARQUAD=1 LINWALL=1` builds. The player rests 516 raw units from a wall (the original: 528) and glides along it, so the recorded keys (open loop) put him elsewhere from the first wall he touches, and the frame he ends in follows.

## Testing without x128: the headless machine

`mjs/tools/machine.mjs` is the C128 as far as this game uses it, in the 6502 emulator of `tools/emu.mjs`: the two RAM banks and the MMU (CR `$ff00`, RCR `$d506`: the common RAM), the VIC's raster counter and its raster interrupt (the KERNAL's, once a frame at line 255, and the game's chain), the I/O registers that read back what was written, the KERNAL entries the game calls (SETBNK, SETLFS, SETNAM, LOAD from the build's disk image into the bank asked for, PLOT, GETIN, the IRQ entry and exit that save and restore CR), and the time: one cycle of the CPU is one cycle of the machine, 63 a line, 312 a frame. The program is the linker's unpacked image, started by its BASIC line's SYS address; it loads its files from `doom128.d64` and reaches the title menu after 2.8 million cycles (0.1 s).

`tools/scenfast.mjs` runs the scenarios of `tests/scenarios.mjs` on it (the same events, holds, closed-loop drivers and checkpoints as `tools/scenario.mjs`: the machine stops at each call of `_readInput`, the keys are poked into the game's variables, a checkpoint reads every variable by name), and `scenario.mjs` hands over to it when `HEADLESS=1`. `test-all` does by default; `HEADLESS=0` runs the same tests in x128 as before. A full `test-all` is 30 seconds (level 1 in 5, the level change path through levels 2-9 in 13) instead of 5 minutes, and the answer is the same every time: x128 hung now and then (a monitor that did not reply), the machine does not.

What the machine does not model (a test that needs it must run in x128): sprites, the display (the view is bank 1 RAM the game fills, the model checks of `tools/hrcheck.mjs` and `cqcheck.mjs` read it), the SID, the CIA timers and serial bus, the keyboard matrix (all keys released; a scenario pokes the key variables). The variables that x128 leaves different (the zero page the KERNAL left, the keyboard lines) are in `tests/headless.json`, skipped when `HEADLESS=1`. Not run on it: `shot.mjs` (a screenshot of the title: `test-boot.mjs` checks the start instead), the benchmarks of `tools/bench*.mjs` (cycles are the CPU's, not the VIC's: they do not need x128 either, but still use `scenedump`).

## Calling conventions

The cc65 code passed arguments on a software stack (`sp`), and the first asm port made that stack image static cells (`_name_args`), which the callers fill and the callee loads again. Where a routine is rewritten the arguments go where they are used:
- a short routine takes its arguments in the zero page scratch registers `tmp1`-`tmp4` ($12-$15) and A/X/Y, and clobbers them (any `jsr` clobbers A, X, Y and tmp1-tmp4 unless its header says otherwise): `P_ApproxDistance` (dx in tmp1:tmp2, dy in tmp3:tmp4; A the distance), `objectDistanceFromPlayer` (Y the object), `secSlots` (X the sector: ptr1-ptr3), `moveObjectToSector` (A the sector, X the object), `takeObjectOut` (A the object);
- routines that pass their arguments on share the cells instead of copying them: `drawDoor`'s arguments are `drawWall`'s, `drawObject` reads the span x_L, x_R in the cells of `drawObjectsInSector`;
- a table that a getter returned an element of is read where it is used (`ldy idx` / `lda objType,y`), and `lda M / tax` is `lax M`.

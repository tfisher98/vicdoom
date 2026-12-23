# vicdoom128 -- built by the mjs assembler stack, no cc65

```
git submodule update --init   # mjs/vendor/lest: lest-c64's tools (d64lib, and the layout engine to come), branch tools-compact-overlap
node mjs/build.mjs            # -> mjs/build/doom128.d64   (needs node and exomizer; no cc65)
node mjs/test-all.mjs         # build + test: blobs, title screen, GAME STATE in x128 (byte checks against the original too when a reference build is in the root)
```

`mjs/build/doom128.d64` is the C=128 disk of `make128.bat`: same 32 files, same order, **every file byte-identical** (the main program is the same exomizer-packed
image). `build.mjs` is: `link.mjs natural` (asm modules -> the cfg's memory map -> images) -> exomizer sfx -> d64lib.

## What is where

| path | what |
|---|---|
| `mjs/asm/*.asm` | the 24 project modules (the hand-written `.s`, and the C modules as compiler output with the C statements **and the C file's comments** as `;` lines) |
| `mjs/asm/rt/*.asm` | the cc65 runtime library, 81 modules, disassembled from the original build (no source exists here) + `_equates.asm` (KERNAL / system symbols) |
| `mjs/asm/levels/*.asm`, `mjs/asm/music/*.asm` | levels 2-9 and all the music, each assembled ON ITS OWN at its load address (`blobs.mjs`): the separately loadable files |
| `mjs/assets/text/` | the text screens (help, victory, credits, order), raw |
| `mjs/vendor/lest` | git submodule: tfisher98/lest-c64 @ tools-compact-overlap -- `src/d64lib.js`, and `tools/layout/` (the layout engine as a library; this program supplies its memory map `layout/merged.cfg`, zero-page pool `layout/zp.json` and module format) |
| `mjs/tools/asm.mjs` | the assembler (lest-c64's `asm6502.mjs`, grown to reproduce ca65: expressions, illegal opcodes, ca65's long-branch rule, `!res`, PETSCII charmap) |
| `mjs/link.mjs` | cfg-driven linker. `natural`: the real layout. `pinned <mod>`: one module at the original's addresses, compared byte for byte |
| `mjs/tools/ca65tr.mjs`, `ccomments.mjs`, `rtgen.mjs`, `gen-cc65.sh`, `translate-all.mjs` | the porting tools (one-time; cc65 is only needed to rerun `gen-cc65.sh`) |
| `mjs/tools/vice.mjs`, `shot.mjs` | x128 harness: monitor session (resynchronised on connect), deterministic screenshots |
| `mjs/tools/scenario.mjs`, `mjs/tests/scenarios.mjs`, `mjs/test-state.mjs`, `mjs/tests/baseline/*.json`, `mjs/tests/volatile.json` | GAME-STATE tests (below) |
| `mjs/test-all.mjs` | the whole suite |

## How the port is checked

**Bytes** (only while the layout is the original's): `link.mjs natural` assembles everything from `mjs/asm` and, if the original build's outputs (`ref-build.bat`) are in the repo root,
requires all 151 module chunks, every exported label and all 9 output files to equal the original's; `blobs.mjs` does the same for the 19 level/music files against `src/levels` and `mid2vic`.

**Game state** (survives any re-layout): `test-state.mjs` runs a scenario in x128 and compares the game's variables **by name**. The scenario stops the machine at the k-th call of
`_readInput` (once per game frame) and pokes the keys the game would have scanned, so what happens depends on frame counts, not time. `link.mjs` writes `build/img/vars.json`
(every variable of ZP/DATA/BSS: name, address, size) and `syms.json`; the test reads whatever the build's tables say, so no address is baked into a test.
- `level1`: new game from the title menu, walk, turn, fire, use, strafe, back (8 checkpoints).
- `levels`: warps through the game's own next-level path (`level`, `clev`, `endLevel`), so each of levels 2-9 and its music is loaded from the DISK, in god mode; walks in each (17 checkpoints).
- 475 variables per checkpoint; 7 timing-dependent ones are skipped (`tests/volatile.json`: music position, `_frame`, `_acidBurn`, ...; found by running a scenario twice on one build).
- Baselines (`tests/baseline/*.json`) were recorded from the ORIGINAL cc65 build. After an intended behaviour change, re-record from the new build and say why in the commit.
  `node mjs/test-state.mjs record|check|volatile <d64> <imgDir> <scenario>`. A negative control (an injected difference) is found.

Whole-memory dumps of two runs are NOT compared: VICE's host-time-dependent parts make even two runs of the same disk differ in cycle counts by a few hundred thousand.

## The layout engine (`node mjs/build.mjs --layout`)

The unmodified build reproduces the cc65 layout byte for byte; `--layout` runs the layout library (`mjs/vendor/lest/tools/layout`, in the lest tools branch: config parser, classification, zero-page promotion, load/run copy routine; unit tests `node mjs/vendor/lest/tools/layout/test.mjs`) on the modules first (images in `build/img-layout`, disk `build/doom128-layout.d64`).
Pass 1 is **zero-page promotion**: BSS variables whose address nobody takes are ranked by instructions-shortened per byte and packed into the conservative pool
(`layout/zp.json`, from `zpmap.mjs`; the KERNAL's zero-page writes were traced in x128 by `zpprobe.mjs`, `layout/zpprobe.json`). Each promoted variable's lines leave the BSS chunk, `name = $xx`
goes to a generated ZEROPAGE chunk, and a generated `zpinit` (hooked into `zerobss`, which uses `__BSS_RUN__`/`__BSS_SIZE__` now) clears it.
Result on the first run: 22 variables in 26 bytes, 321 instructions shortened, main image −295 bytes, and **−2,275 emulated cycles per game frame (−0.94%)** over the `level1` walk (`node mjs/cyc.mjs <d64> <imgDir>`: 242,453 → 240,178).
`node mjs/test-all.mjs --layout` checks it by game state: every variable by name equal to the cc65 baseline except the layout-dependent ones (tables of addresses, scratch registers, self-modified startup code: `tests/layout-dependent.json`).
`tools/classify.mjs` is the analysis it uses (FIXED / PAGE / ALIGN / MOVE per variable, what the cfg pins per segment).

## Generators, options and merged files

- **Generated math tables.** `mjs/generators/math.mjs`: `log2tab`, `exp2tab`, `sintab` (the LUTS segment) and the four quarter-square multiply tables are formulas, found by matching the original
  hand-pasted bytes exactly (`node mjs/generators/check.mjs`, against `golden.json`: the original's `sluts` file and HILUTS read from x128 after its own run-time generation).
  An asm module says `!gen <name>`; the module reader (`link.mjs`) expands it. `!ifopt NAME=value` / `!else` / `!endif` select code by build option.
- **MULTAB=static** builds the multiply tables into HILUTS at build time and turns `_generateMulTab` into an `rts`: −68 bytes of image, but +938 bytes in the packed program (the tables
  compress poorly), so the default stays run-time generation. Real HILUTS data forces the file builder to pad to its true address (`$9800`).
- **MERGE=1** stores `stackcode`, `sluts`, `lowcode` and `hicode` in the main image (`layout/merged.cfg`: ld65-style `load = LOADIMG, run = <old address>`). They are assembled at their run
  addresses; the file builder appends their bytes after HILUTS; a generated `copyimg` (`loadcopyModule` from the layout library, called first thing by `zerobss`) copies them to `$0100`, `$0f00`, `$1140`, `$ad00`
  before the BSS is cleared or the multiply tables built (the images sit where those go). The disk loses four files and the four KERNAL loads at boot (28 files, 453 blocks free; the packed
  program grows by 2,224 bytes). Levels, music, sounds and textures stay separate files. `exomizer` cannot do this itself: given several files it crunches one contiguous range, which would
  decrunch zeros over the system pages between `$0100` and `$0f00`.
- Any non-default option or `--layout` is a *variant*: images in `build/img-layout`, disk `build/doom128-layout.d64`, no byte comparison with the original. They combine
  (`MERGE=1 node mjs/test-all.mjs --layout` passes). Hand-edited modules start with `; HAND-EDITED` and are skipped by `translate-all.mjs` and `rtgen.mjs`.

## A bug of the original, found from a dumped frame (FIXDRAW=1)

A user dumped a glitched frame from an interactive x128 (binary monitor, `mjs/tools/binmon.mjs`; `bsave` of the 64K). `tools/vicshot.mjs` rendered the screen from the dump; `tools/emu.mjs`
(a complete 6502 built from the assembler's opcode table) replayed `displayRenderFrame` from the dump's state and reproduced the picture exactly (`replay.mjs`, `tools/colcheck.mjs`).
Cause, in the original cc65 build: `drawColumn`'s "same h as last time" shortcut (`_drawColumnSameY`) trusts `fullheight` to say that `height` and `texY` are still the previous column's, but
`drawColumnTransparent` overwrites both (its first instruction is `sta height`) and leaves `fullheight` alone. After a frame that ends in transparent objects, the next frame's first wall columns
whose h equals the last wall column's take the shortcut with the OBJECT's height (clamped to 32 for a large one): columns drawn at full clipped height.
`FIXDRAW=1` (4 bytes, 5 cycles per transparent column) invalidates the cache at the transparent routine's entry. `node mjs/test-colcheck.mjs <d64> <imgDir>` plays level 1, captures the
whole memory every 10 frames and replays each state: the default build draws a whole frame at the wrong height in 1 of 37 sampled frames, the fixed one in none
(`FIXDRAW=1 node mjs/test-all.mjs` runs it). The fix changes one variable on purpose (`fullheight`), so the game-state test skips it for this variant.

## VICE rules

`tools/vice.mjs` never lets more than `MAXVICE` (default 2, at most 3) emulators run at once: each launch takes a slot file in `mjs/build/tmp/vice-slots/`.
It kills only the process tree it started. The text monitor is resynchronised on connect (a stale prompt would otherwise make every reply lag one command).

## Working on the code from here

The `.asm` files are now the source: edit them, `node mjs/test-all.mjs`. A change that alters bytes will (rightly) make the byte-identity checks fail; for an
intended change, run `link.mjs natural` and take the new image as the new reference (or drop the check for the module you changed). Not yet done (cosmetic,
nothing depends on it): the library's disassembly still has numeric immediates where the original had `<symbol` / `>symbol`; `callirq`/`condes` name their tables by
the first label at the address instead of `__INTERRUPTOR_TABLE__`; the levels 2-9 and the other music are binary assets rather than assembled from `src/levels/*.s`.

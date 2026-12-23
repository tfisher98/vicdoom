# vicdoom128 -- built by the mjs assembler stack, no cc65

```
node mjs/build.mjs            # -> mjs/build/doom128.d64   (needs node and exomizer; no cc65)
node mjs/test-all.mjs         # build + prove it is the original (needs the reference build, see below, and x128)
```

`mjs/build/doom128.d64` is the C=128 disk of `make128.bat`: same 32 files, same order, **every file byte-identical** (the main program is the same exomizer-packed
image). `build.mjs` is: `link.mjs natural` (asm modules -> the cfg's memory map -> images) -> exomizer sfx -> d64lib.

## What is where

| path | what |
|---|---|
| `mjs/asm/*.asm` | the 24 project modules (the hand-written `.s`, and the C modules as compiler output with the C statements **and the C file's comments** as `;` lines) |
| `mjs/asm/rt/*.asm` | the cc65 runtime library, 81 modules, disassembled from the original build (no source exists here) + `_equates.asm` (KERNAL / system symbols) |
| `mjs/assets/` | levels 2-9, their music, intermission/victory music and the text screens: static files with their load addresses |
| `mjs/tools/asm.mjs` | the assembler (lest-c64's `asm6502.mjs`, grown to reproduce ca65: expressions, illegal opcodes, ca65's long-branch rule, `!res`, PETSCII charmap) |
| `mjs/link.mjs` | cfg-driven linker. `natural`: the real layout. `pinned <mod>`: one module at the original's addresses, compared byte for byte |
| `mjs/tools/ca65tr.mjs`, `ccomments.mjs`, `rtgen.mjs`, `gen-cc65.sh`, `translate-all.mjs` | the porting tools (one-time; cc65 is only needed to rerun `gen-cc65.sh`) |
| `mjs/tools/vice.mjs`, `shot.mjs`, `test-play.mjs`, `test-all.mjs` | x128 harness: monitor session, deterministic screenshots, scripted play-through |

## How the port is checked

The original build (`ref-build.bat` = `make128.bat` minus the launch) is the oracle: `refimage.mjs` loads its output into one memory picture and its `map.txt` into a
module/segment table. `link.mjs natural` assembles everything from `mjs/asm` and requires all 151 module chunks, every exported label and all 9 output files
(`doom_u128.prg stackcode sluts lowcode textures hicode e1m1 e1m1mus sounds`) to equal the original's. Then `test-all.mjs` checks the disk, boots both disks in x128
for the same number of cycles (identical title-screen PNG) and plays both through the game's own input path with monitor breakpoints (menu -> new game -> walk, turn,
walk): the camera position and angle at nine checkpoints are the same.

(Whole-memory dumps of two runs are NOT compared: VICE's host-time-dependent parts make even two runs of the same disk differ in cycle counts by a few hundred
thousand. The checkpoint states are what is deterministic.)

## VICE rules

`tools/vice.mjs` never lets more than `MAXVICE` (default 2, at most 3) emulators run at once: each launch takes a slot file in `mjs/build/tmp/vice-slots/`.
It kills only the process tree it started. The text monitor is resynchronised on connect (a stale prompt would otherwise make every reply lag one command).

## Working on the code from here

The `.asm` files are now the source: edit them, `node mjs/test-all.mjs`. A change that alters bytes will (rightly) make the byte-identity checks fail; for an
intended change, run `link.mjs natural` and take the new image as the new reference (or drop the check for the module you changed). Not yet done (cosmetic,
nothing depends on it): the library's disassembly still has numeric immediates where the original had `<symbol` / `>symbol`; `callirq`/`condes` name their tables by
the first label at the address instead of `__INTERRUPTOR_TABLE__`; the levels 2-9 and the other music are binary assets rather than assembled from `src/levels/*.s`.

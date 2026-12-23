# vicdoom128 on the mjs assembler stack -- plan

Goal: the C=128 build of vicdoom (`make128.bat`) rebuilt WITHOUT cc65 -- `node mjs/build.mjs` produces the same `doom128.d64` from
assembly sources, using lest-c64's JS assembler (`asm6502.mjs`) and disk writer (`d64lib.js`), tested through the VICE x128 monitor.
cc65 stays on the machine only as a one-time porting aid (`cc65 -S` output, `da65`-style disassembly of its runtime library); once a module is
ported its `.c` / `.s` is no longer a build input.

## The oracle

The original build is deterministic (11 s). `make128.bat` minus its last line is `ref-build.bat`; its outputs are the reference:
`doom_u128.prg` (main image, file offset 0 = $1bff), `lowcode sluts stackcode hicode textures e1m1 e1m1mus sounds` (separately loaded
segments), `map.txt` (every module's segment offset and size), `labels.txt` (every symbol).
`mjs/tools/refimage.mjs` loads all of it into one 64K memory picture plus a table `module -> segment -> [address, size]`.
Everything below is checked against that picture, byte for byte. **A port is not "done" until its bytes equal the original's.**

## The pieces

1. **Harness (done, stage 0).** `tools/vice.mjs` launches x128 (never more than 3 at once -- slot files, default 2), `session()` boots a
   d64 in warp, then stops the CPU and hands over a monitor (`mem`, `cmd`). `stage0/hello.asm` -> `build/hello.d64` proves the chain.
2. **Assembler extensions** (`tools/asm.mjs`, from asm6502.mjs): full expression grammar (precedence, parentheses, `<` `>` `*` `/` `<<` `>>` `&` `|`),
   illegal opcodes the source uses (`lax`, `axs`/`sbx`, `top`/`nop abs`), `jeq/jne/...` with ca65's long-branch rule, `!text`, `!res` (BSS: advance
   without emitting), `!align`, per-module local labels.
3. **Translator** (`tools/ca65tr.mjs`): ca65 / cc65-output syntax -> mjs syntax, one `asm/<module>.asm` per original module with `!segment NAME`
   switches. Handles `.proc`, `@local`, `.macro` (expanded by the translator), `.if`, `.include`, `.byte/.word/.res`, `.import/.export` (symbol bookkeeping).
   cc65 output comes from `cc65 -t c128 -O -Cl --add-source`, so every compiled function keeps its C source lines as comments (the "re-integrate
   the C comments" step); hand-written `.s` keeps its own comments.
4. **Runtime library** (`pushax`, `tosaddax`, ... about 80 modules out of `c128.lib`): no source on this machine, so each module-segment is read out
   of the reference image and disassembled (`tools/disasm.mjs`, labels from the map). Startup (`crt0`, `zerobss`, `callmain`, `condes`) is hand-checked.
5. **Linker** (`link.mjs`): the original `doom_c128_cc65.cfg` memory map expressed as data. Modules' segment chunks are concatenated in link order into
   the cfg's regions and assembled in one pass. **Pinned mode** places every chunk at its reference address, so one module can be ported and
   compared while the rest are missing; **natural mode** (the real build) must reproduce the same addresses.
6. **Disk.** Same files, same names as `make128.bat` (`DOOM128` exomizer-packed sfx + `PTEXTURES PE1M1..9 PE1M*MUS PINTERMUS ... PORDER.TXT`), written
   with d64lib; load addresses prepended by node instead of `prepend_load_address.exe`.

## Order of work (each step ends with "bytes equal the reference" or a recorded, understood difference)

| step | what | check |
|---|---|---|
| 0 | hello world d64 on x128 | marker + screen row via monitor (done) |
| 1 | refimage.mjs + ref build in tree | picture reproduces `doom_u128.prg`; module table covers every byte |
| 2 | asm.mjs extensions + ca65tr.mjs on the smallest modules (`zeropage`, `core_system`, `m_random`, `cheatsAsm`, `utilAsm_c128`) | module bytes == reference |
| 3 | data modules: `doomfont`, `doomlogo`, `textures`, `dpsounds`, `playSound_c128` (music), `mapAsm` (map data) | byte-identical |
| 4 | the larger hand-written asm: `core_math`, `display_screen`, `drawLine`, `drawColumnAsm_c128`, `enemy`, `mapAsm` code | byte-identical |
| 5 | the cc65-generated C modules, smallest first: `core_system_c`, `automap`, `display_screen_c`, `summary`, `menu`, `display_geometry`, `p_enemy`, `vicdoom` | byte-identical |
| 6 | the library modules and startup | byte-identical |
| 7 | natural-mode link (no pinning): the whole image equals the reference | whole-image compare |
| 8 | disk assembly: `build.mjs` writes `doom128.d64` | file list + every file's bytes equal `ref` d64's |
| 9 | run it: x128 boots both disks, same inputs, same cycle count, compare 64K RAM and screen | identical state, then play-through smoke test (menu -> level 1 -> move) |
| 10 | clean-up: drop the pinning scaffolding, replace numeric addresses by labels in the disassembled library, keep the C comments, delete the `.c` build inputs | rebuild still byte-identical |

A boot to a visible screen comes at step 2-3 (the stage-0 d64 style, with ported modules); the full game at step 9.

## Status (2026-12-23)

Steps 0-9 are done: `node mjs/build.mjs` builds `mjs/build/doom128.d64` with no cc65; all 151 module chunks, every exported label, all 9 output files and all 32 disk files
equal the cc65 build; x128 boots the disk to the identical title screen and the scripted play-through matches the original checkpoint for checkpoint (`node mjs/test-all.mjs`).
Step 10 (clean-up of the disassembled library, assembling levels 2-9 from `src/levels`) is open; see README.md.

## Status update (2026-12-23, later)

The byte-identity check against the cc65 build served its purpose (getting the port running) and is retired: `mjs/asm/*.asm` are the source, the build is the optimised one (layout engine, merged files,
the drawing fix), and behaviour is checked by game-state baselines and the render check (see README.md). The porting tools refuse to run without `PORTING=1`.

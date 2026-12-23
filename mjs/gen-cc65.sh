#!/bin/sh
[ "$PORTING" = "1" ] || { echo "one-time porting tool: it regenerates mjs/gen*, which feed translate-all (the asm is the source now). PORTING=1 to run anyway."; exit 2; }
# gen-cc65.sh: the one place cc65 is still used -- to turn the C modules into assembly ONCE (mjs/gen/*.s), with the C statements as comments
# (--add-source), then ccomments.mjs adds the C file's own comments (mjs/gen-c/*.s). Same options as make128.bat: -t c128 -O -Cl.
# The checked-in mjs/asm/*.asm are the result; nothing in a normal build runs this.
CC65=${CC65:-/d/retro/cc65-2.13/bin/cc65}
mkdir -p mjs/gen mjs/gen-c
for f in core_system_c display_screen_c display_geometry vicdoom menu automap p_enemy summary; do
  $CC65 -t c128 -O -Cl -I /d/retro/cc65-2.13/include -I src -I src/textures -I . --add-source -o mjs/gen/$f.s src/$f.c
  node mjs/tools/ccomments.mjs src/$f.c mjs/gen/$f.s mjs/gen-c/$f.s
done

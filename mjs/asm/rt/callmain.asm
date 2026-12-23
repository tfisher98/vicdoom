; callmain  (cc65 runtime library module callmain.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
callmain:
	lda __argc
	ldx __argc+1
	jsr pushax
	lda __argv
	ldx __argv+1
	jsr pushax
	ldy #$04
	jmp _main

!segment BSS
__argc:
	!res 2
__argv:
	!res 2

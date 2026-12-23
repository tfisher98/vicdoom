; llt  (cc65 runtime library module llt.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
toslteax:
	jsr toslcmp
	jmp boollt

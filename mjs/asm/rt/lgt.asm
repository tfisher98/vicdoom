; lgt  (cc65 runtime library module lgt.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
tosgteax:
	jsr toslcmp
	jmp boolgt

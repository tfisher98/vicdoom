; shrax1  (cc65 runtime library module shrax1.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
shrax1:
	stx tmp1
	lsr tmp1
	ror
	ldx tmp1
	rts

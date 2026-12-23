; shrax2  (cc65 runtime library module shrax2.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
shrax2:
	stx tmp1
	lsr tmp1
	ror
	lsr tmp1
	ror
	ldx tmp1
	rts

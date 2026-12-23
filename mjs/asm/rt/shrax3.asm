; shrax3  (cc65 runtime library module shrax3.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
shrax3:
	stx tmp1
	lsr tmp1
	ror
	lsr tmp1
	ror
	lsr tmp1
	ror
	ldx tmp1
	rts

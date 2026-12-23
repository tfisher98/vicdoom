; shrax4  (cc65 runtime library module shrax4.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
shrax4:
	stx tmp1
	lsr tmp1
	ror
	lsr tmp1
	ror
	lsr tmp1
	ror
	lsr tmp1
	ror
	ldx tmp1
	rts

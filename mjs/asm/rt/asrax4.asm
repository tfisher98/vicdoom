; asrax4  (cc65 runtime library module asrax4.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
asrax4:
	stx tmp1
	cpx #$80
	ror tmp1
	ror
	cpx #$80
	ror tmp1
	ror
	cpx #$80
	ror tmp1
	ror
	cpx #$80
	ror tmp1
	ror
	ldx tmp1
	rts

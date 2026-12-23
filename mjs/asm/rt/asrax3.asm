; asrax3  (cc65 runtime library module asrax3.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
asrax3:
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
	ldx tmp1
	rts

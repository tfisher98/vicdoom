; asreax4  (cc65 runtime library module asreax4.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
asreax4:
	stx tmp1
	ldx sreg+1
	ldy #$04
asreax4_L8824:
	cpx #$80
	ror sreg+1
	ror sreg
	ror tmp1
	ror
	dey
	bne asreax4_L8824
	ldx tmp1
	rts

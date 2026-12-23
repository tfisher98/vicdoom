; div  (cc65 runtime library module div.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
tosdiva0:
	ldx #$00
tosdivax:
	jsr popsargs
	jsr udiv16
	ldx sreg+1
	lda tmp1
	eor tmp2
	bpl div_L88c3
	lda sreg
	jmp negax
div_L88c3:
	lda sreg
	rts

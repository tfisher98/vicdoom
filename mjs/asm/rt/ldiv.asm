; ldiv  (cc65 runtime library module ldiv.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
tosdiv0ax:
	ldy #$00
	sty sreg
	sty sreg+1
tosdiveax:
	jsr poplsargs
	jsr udiv32
	ldx ptr1+1
	lda tmp1
	eor tmp2
	bpl ldiv_Pos
	lda ptr1
	jmp negeax
ldiv_Pos:
	lda ptr1
	rts

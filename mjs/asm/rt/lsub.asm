; lsub  (cc65 runtime library module lsub.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
tossub0ax:
	ldy #$00
	sty sreg
	sty sreg+1
tossubeax:
	sec
	eor #$ff
	ldy #$00
	adc (sp),y
	iny
	pha
	txa
	eor #$ff
	adc (sp),y
	tax
	iny
	lda (sp),y
	sbc sreg
	sta sreg
	iny
	lda (sp),y
	sbc sreg+1
	sta sreg+1
	pla
	jmp addysp1

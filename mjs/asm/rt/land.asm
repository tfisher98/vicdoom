; land  (cc65 runtime library module land.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
tosand0ax:
	ldy #$00
	sty sreg
	sty sreg+1
tosandeax:
	ldy #$00
	and (sp),y
	sta tmp1
	iny
	txa
	and (sp),y
	tax
	iny
	lda sreg
	and (sp),y
	sta sreg
	iny
	lda sreg+1
	and (sp),y
	sta sreg+1
	lda tmp1
	jmp addysp1

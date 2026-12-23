; ladd  (cc65 runtime library module ladd.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
tosadd0ax:
	ldy #$00
	sty sreg
	sty sreg+1
tosaddeax:
	clc
	ldy #$00
	adc (sp),y
	iny
	sta tmp1
	txa
	adc (sp),y
	tax
	iny
	lda sreg
	adc (sp),y
	sta sreg
	iny
	lda sreg+1
	adc (sp),y
	sta sreg+1
	lda tmp1
	jmp addysp1

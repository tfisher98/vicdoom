; lmul  (cc65 runtime library module lmul.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
tosmul0ax:
tosumul0ax:
	ldy #$00
	sty sreg
	sty sreg+1
mul32:
tosmuleax:
tosumuleax:
	sta ptr1
	stx ptr1+1
	ldy #$00
	lda (sp),y
	sta ptr3
	iny
	lda (sp),y
	sta ptr3+1
	iny
	lda (sp),y
	sta ptr4
	iny
	lda (sp),y
	sta ptr4+1
	jsr addysp1
	lda #$00
	sta tmp4
	sta tmp3
	sta tmp2
	ldy #$20
lmul_L8a69:
	lsr tmp4
	ror tmp3
	ror tmp2
	ror
	ror sreg+1
	ror sreg
	ror ptr1+1
	ror ptr1
	bcc lmul_L8a91
	clc
	adc ptr3
	pha
	lda ptr3+1
	adc tmp2
	sta tmp2
	lda ptr4
	adc tmp3
	sta tmp3
	lda ptr4+1
	adc tmp4
	sta tmp4
	pla
lmul_L8a91:
	dey
	bpl lmul_L8a69
	lda ptr1
	ldx ptr1+1
	rts

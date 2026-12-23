; mul  (cc65 runtime library module mul.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
tosmulax:
tosumulax:
	sta ptr4
	txa
	beq mul_L8c2c
	stx ptr4+1
	jsr popsreg
	lda #$00
	ldx sreg+1
	beq mul_L8c2f
	sta tmp1
	ldy #$10
	lsr ptr4+1
	ror ptr4
mul_L8c11:
	bcc mul_L8c1d
	clc
	adc sreg
	pha
	txa
	adc tmp1
	sta tmp1
	pla
mul_L8c1d:
	ror tmp1
	ror
	ror ptr4+1
	ror ptr4
	dey
	bne mul_L8c11
	lda ptr4
	ldx ptr4+1
	rts
mul_L8c2c:
	jmp mul8x16
mul_L8c2f:
	ldy sreg
	ldx ptr4
	stx sreg
	ldx ptr4+1
	sty ptr4
	ldy #$08
	jmp mul8x16a

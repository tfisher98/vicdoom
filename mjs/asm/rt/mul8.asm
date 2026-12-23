; mul8  (cc65 runtime library module mul8.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
tosmula0:
tosumula0:
	sta ptr4
mul8x16:
	jsr popsreg
	lda #$00
	ldy #$08
	ldx sreg+1
	beq mul8_mul8x8
mul8x16a:
	sta ptr4+1
	lsr ptr4
mul8_L8c4f:
	bcc mul8_L8c5b
	clc
	adc sreg
	pha
	txa
	adc ptr4+1
	sta ptr4+1
	pla
mul8_L8c5b:
	ror ptr4+1
	ror
	ror ptr4
	dey
	bne mul8_L8c4f
	tax
	lda ptr4
	rts
mul8_mul8x8:
	lsr ptr4
mul8_L8c69:
	bcc mul8_L8c6e
	clc
	adc sreg
mul8_L8c6e:
	ror
	ror ptr4
	dey
	bne mul8_L8c69
	tax
	lda ptr4
	rts

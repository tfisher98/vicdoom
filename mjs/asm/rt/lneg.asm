; lneg  (cc65 runtime library module lneg.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
negeax:
	clc
	eor #$ff
	adc #$01
	pha
	txa
	eor #$ff
	adc #$00
	tax
	lda sreg
	eor #$ff
	adc #$00
	sta sreg
	lda sreg+1
	eor #$ff
	adc #$00
	sta sreg+1
	pla
	rts

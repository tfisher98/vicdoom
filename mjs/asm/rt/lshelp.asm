; lshelp  (cc65 runtime library module lshelp.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
poplsargs:
	jsr getlop
	lda sreg+1
	sta tmp1
	bpl lshelp_L1
	clc
	lda ptr1
	eor #$ff
	adc #$01
	sta ptr1
	lda ptr1+1
	eor #$ff
	adc #$00
	sta ptr1+1
	lda sreg
	eor #$ff
	adc #$00
	sta sreg
	lda sreg+1
	eor #$ff
	adc #$00
	sta sreg+1
lshelp_L1:
	lda ptr4+1
	sta tmp2
	bpl lshelp_L2
	clc
	lda ptr3
	eor #$ff
	adc #$01
	sta ptr3
	lda ptr3+1
	eor #$ff
	adc #$00
	sta ptr3+1
	lda ptr4
	eor #$ff
	adc #$00
	sta ptr4
	lda ptr4+1
	eor #$ff
	adc #$00
	sta ptr4+1
lshelp_L2:
	rts

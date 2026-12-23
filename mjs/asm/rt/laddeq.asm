; laddeq  (cc65 runtime library module laddeq.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
laddeq1:
	lda #$01
laddeqa:
	ldx #$00
	stx sreg
	stx sreg+1
laddeq:
	sty ptr1+1
	ldy #$00
	clc
	adc (ptr1),y
	sta (ptr1),y
	pha
	iny
	txa
	adc (ptr1),y
	sta (ptr1),y
	tax
	iny
	lda sreg
	adc (ptr1),y
	sta (ptr1),y
	sta sreg
	iny
	lda sreg+1
	adc (ptr1),y
	sta (ptr1),y
	sta sreg+1
	pla
	rts

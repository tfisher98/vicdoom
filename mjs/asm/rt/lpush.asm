; lpush  (cc65 runtime library module lpush.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
push0ax:
	ldy #$00
	sty sreg
	sty sreg+1
pusheax:
	pha
	jsr decsp4
	ldy #$03
	lda sreg+1
	sta (sp),y
	dey
	lda sreg
	sta (sp),y
	dey
	txa
	sta (sp),y
	dey
	pla
	sta (sp),y
	rts

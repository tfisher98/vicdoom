; add  (cc65 runtime library module add.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
tosadda0:
	ldx #$00
tosaddax:
	clc
	ldy #$00
	adc (sp),y
	iny
	pha
	txa
	adc (sp),y
	tax
	clc
	lda sp
	adc #$02
	sta sp
	bcc add_L878a
	inc sp+1
add_L878a:
	pla
	rts

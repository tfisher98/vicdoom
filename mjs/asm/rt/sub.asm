; sub  (cc65 runtime library module sub.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
tossuba0:
	ldx #$00
tossubax:
	sec
	eor #$ff
	ldy #$00
	adc (sp),y
	iny
	pha
	txa
	eor #$ff
	adc (sp),y
	tax
	pla
	jmp addysp1

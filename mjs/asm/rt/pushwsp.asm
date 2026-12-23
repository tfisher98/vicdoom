; pushwsp  (cc65 runtime library module pushwsp.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
pushw0sp:
	ldy #$03
pushwysp:
	lda sp
	sec
	sbc #$02
	sta sp
	bcs pushwsp_L8cee
	dec sp+1
pushwsp_L8cee:
	lda (sp),y
	tax
	dey
	lda (sp),y
	ldy #$00
	sta (sp),y
	iny
	txa
	sta (sp),y
	rts

; toslong  (cc65 runtime library module toslong.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
tosulong:
	pha
	jsr decsp2
	ldy #$02
	lda (sp),y
	ldy #$00
	sta (sp),y
	ldy #$03
	lda (sp),y
toslong_toslong1:
	ldy #$01
	sta (sp),y
	lda #$00
toslong_toslong2:
	iny
	sta (sp),y
	iny
	sta (sp),y
	pla
	rts
toslong:
	pha
	jsr decsp2
	ldy #$02
	lda (sp),y
	ldy #$00
	sta (sp),y
	ldy #$03
	lda (sp),y
	bpl toslong_toslong1
	ldy #$01
	sta (sp),y
	lda #$ff
	bne toslong_toslong2

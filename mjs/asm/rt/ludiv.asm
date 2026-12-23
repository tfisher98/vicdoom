; ludiv  (cc65 runtime library module ludiv.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
tosudiv0ax:
	ldy #$00
	sty sreg
	sty sreg+1
tosudiveax:
	jsr getlop
	jsr udiv32
	lda ptr1
	ldx ptr1+1
	rts
getlop:
	sta ptr3
	stx ptr3+1
	lda sreg
	sta ptr4
	lda sreg+1
	sta ptr4+1
	ldy #$00
	lda (sp),y
	sta ptr1
	iny
	lda (sp),y
	sta ptr1+1
	iny
	lda (sp),y
	sta sreg
	iny
	lda (sp),y
	sta sreg+1
	jmp addysp1
udiv32:
	lda #$00
	sta ptr2+1
	sta tmp3
	sta tmp4
	ldy #$20
ludiv_L8b8d:
	asl ptr1
	rol ptr1+1
	rol sreg
	rol sreg+1
	rol
	rol ptr2+1
	rol tmp3
	rol tmp4
	pha
	cmp ptr3
	lda ptr2+1
	sbc ptr3+1
	lda tmp3
	sbc ptr4
	lda tmp4
	sbc ptr4+1
	bcc ludiv_L8bc1
	sta tmp4
	pla
	sbc ptr3
	pha
	lda ptr2+1
	sbc ptr3+1
	sta ptr2+1
	lda tmp3
	sbc ptr4
	sta tmp3
	inc ptr1
ludiv_L8bc1:
	pla
	dey
	bne ludiv_L8b8d
	sta ptr2
	rts

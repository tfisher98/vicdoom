; udiv  (cc65 runtime library module udiv.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
tosudiva0:
	ldx #$00
tosudivax:
	sta ptr4
	stx ptr4+1
	jsr popsreg
	jsr udiv16
	lda sreg
	ldx sreg+1
	rts
udiv16:
	lda #$00
	sta ptr1+1
	ldy #$10
	ldx ptr4+1
	beq udiv_udiv16by8a
udiv_L0:
	asl sreg
	rol sreg+1
	rol
	rol ptr1+1
	pha
	cmp ptr4
	lda ptr1+1
	sbc ptr4+1
	bcc udiv_L1
	sta ptr1+1
	pla
	sbc ptr4
	pha
	inc sreg
udiv_L1:
	pla
	dey
	bne udiv_L0
	sta ptr1
	rts
udiv_udiv16by8a:
	asl sreg
	rol sreg+1
	rol
	bcs udiv_L8df9
	cmp ptr4
	bcc udiv_L8dfd
udiv_L8df9:
	sbc ptr4
	inc sreg
udiv_L8dfd:
	dey
	bne udiv_udiv16by8a
	sta ptr1
	rts

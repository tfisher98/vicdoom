; zerobss  (cc65 runtime library module zerobss.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment INIT
zerobss:
	lda #$88
	sta ptr1
	lda #$94
	sta ptr1+1
	lda #$00
	tay
zerobss_L1:
	ldx #$02
	beq zerobss_L3
zerobss_L2:
	sta (ptr1),y
	iny
	bne zerobss_L2
	inc ptr1+1
	dex
	bne zerobss_L2
zerobss_L3:
	cpy #$b0
	beq zerobss_L4
	sta (ptr1),y
	iny
	bne zerobss_L3
zerobss_L4:
	rts

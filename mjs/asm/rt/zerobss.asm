; zerobss  (cc65 runtime library module zerobss.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment INIT
zerobss:
	lda #$88
	sta ptr1
	lda #$94
	sta ptr1+1
	lda #$00
	tay
	ldx #$02
	beq zerobss_L3719
zerobss_L370f:
	sta (ptr1),y
	iny
	bne zerobss_L370f
	inc ptr1+1
	dex
	bne zerobss_L370f
zerobss_L3719:
	cpy #$b0
	beq zerobss_L3722
	sta (ptr1),y
	iny
	bne zerobss_L3719
zerobss_L3722:
	rts

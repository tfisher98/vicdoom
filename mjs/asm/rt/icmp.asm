; icmp  (cc65 runtime library module icmp.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
tosicmp0:
	ldx #$00
tosicmp:
	sta sreg
	stx sreg+1
	ldy #$00
	lda (sp),y
	tax
	inc sp
	bne icmp_L88d7
	inc sp+1
icmp_L88d7:
	lda (sp),y
	inc sp
	bne icmp_L88df
	inc sp+1
icmp_L88df:
	sec
	sbc sreg+1
	bne icmp_L88ed
	cpx sreg
	beq icmp_L88ec
	adc #$ff
	ora #$01
icmp_L88ec:
	rts
icmp_L88ed:
	bvc icmp_L88ec
	eor #$ff
	ora #$01
	rts

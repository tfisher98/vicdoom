; lcmp  (cc65 runtime library module lcmp.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
toslcmp:
	sta ptr1
	stx ptr1+1
	ldy #$03
	lda (sp),y
	sec
	sbc sreg+1
	bne lcmp_L4
	dey
	lda (sp),y
	cmp sreg
	bne lcmp_L1
	dey
	lda (sp),y
	cmp ptr1+1
	bne lcmp_L1
	dey
	lda (sp),y
	cmp ptr1
lcmp_L1:
	php
	jsr incsp4
	plp
	beq lcmp_L2
	bcs lcmp_L3
	lda #$ff
lcmp_L2:
	rts
lcmp_L3:
	lda #$01
	rts
lcmp_L4:
	bvc lcmp_L5
	eor #$ff
	ora #$01
lcmp_L5:
	php
	jsr incsp4
	plp
	rts

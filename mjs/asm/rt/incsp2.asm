; incsp2  (cc65 runtime library module incsp2.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
popax:
	ldy #$01
	lda (sp),y
	tax
	dey
	lda (sp),y
incsp2:
	inc sp
	beq incsp2_L8923
	inc sp
	beq incsp2_L8925
	rts
incsp2_L8923:
	inc sp
incsp2_L8925:
	inc sp+1
	rts

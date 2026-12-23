; popsreg  (cc65 runtime library module popsreg.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
popsreg:
	pha
	ldy #$01
	lda (sp),y
	sta sreg+1
	dey
	lda (sp),y
	sta sreg
	pla
	jmp incsp2

; staspidx  (cc65 runtime library module staspidx.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
staspidx:
	pha
	sty tmp1
	ldy #$01
	lda (sp),y
	sta ptr1+1
	dey
	lda (sp),y
	sta ptr1
	ldy tmp1
	pla
	sta (ptr1),y
	jmp incsp2

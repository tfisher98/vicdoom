; ldaxsp  (cc65 runtime library module ldaxsp.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
ldax0sp:
	ldy #$01
ldaxysp:
	lda (sp),y
	tax
	dey
	lda (sp),y
	rts

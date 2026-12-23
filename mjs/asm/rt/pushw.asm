; pushw  (cc65 runtime library module pushw.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
pushw:
	ldy #$01
pushwidx:
	sta ptr1
	stx ptr1+1
	lda (ptr1),y
	tax
	dey
	lda (ptr1),y
	jmp pushax

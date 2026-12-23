; ldaxi  (cc65 runtime library module ldaxi.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
ldaxi:
	ldy #$01
ldaxidx:
	sta ptr1
	stx ptr1+1
	lda (ptr1),y
	tax
	dey
	lda (ptr1),y
	rts

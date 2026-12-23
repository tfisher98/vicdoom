; ldai  (cc65 runtime library module ldai.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
ldaidx:
	sta ptr1
	stx ptr1+1
	ldx #$00
	lda (ptr1),y
	bpl ldai_L89f8
	dex
ldai_L89f8:
	rts

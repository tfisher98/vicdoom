; strlen  (cc65 runtime library module strlen.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
_strlen:
	sta ptr1
	stx ptr1+1
	ldx #$00
	ldy #$00
strlen_L1:
	lda (ptr1),y
	beq strlen_L9
	iny
	bne strlen_L1
	inc ptr1+1
	inx
	bne strlen_L1
strlen_L9:
	tya
	rts

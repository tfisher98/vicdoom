; strlen  (cc65 runtime library module strlen.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
_strlen:
	sta ptr1
	stx ptr1+1
	ldx #$00
	ldy #$00
strlen_L8764:
	lda (ptr1),y
	beq strlen_L8770
	iny
	bne strlen_L8764
	inc ptr1+1
	inx
	bne strlen_L8764
strlen_L8770:
	tya
	rts

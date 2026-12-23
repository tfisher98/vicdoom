; cputs  (cc65 runtime library module cputs.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
_cputsxy:
	sta ptr1
	stx ptr1+1
	jsr popa
	jsr _gotoxy
	jmp L0
_cputs:
	sta ptr1
	stx ptr1+1
L0:
	ldy #$00
L1:
	lda (ptr1),y
	beq L9
	iny
	sty tmp1
	jsr _cputc
	ldy tmp1
	bne L1
	inc ptr1+1
	bne L1
L9:
	rts

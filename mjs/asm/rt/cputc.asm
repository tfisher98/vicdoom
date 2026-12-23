; cputc  (cc65 runtime library module cputc.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
_cputcxy:
	pha
	jsr popa
	jsr _gotoxy
	pla
_cputc:
	cmp #$0a
	beq cr
	cmp #$0d
	bne cputc_L8717
	jmp newline
cputc_L8717:
	cmp #$20
	bcc cputdirect
	tay
	bmi cputc_L8738
	cmp #$60
	bcc cputc_L8726
	and #$df
	bne cputdirect
cputc_L8726:
	and #$3f
cputdirect:
	tax
	lda SCROLL
	pha
	lda #$c0
	sta SCROLL
	txa
	jsr PRINT
	pla
	sta SCROLL
	rts
cputc_L8738:
	and #$7f
	cmp #$7e
	bne L6
	lda #$5e
	bne cputdirect
L6:
	ora #$40
	bne cputdirect
cr:
	lda #$00
	sta CURS_X
plot:
	ldy CURS_X
	ldx CURS_Y
	clc
	jmp PLOT

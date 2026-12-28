; cputc  (cc65 runtime library module cputc.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
_cputcxy:
	pha	; cputcxy(x = tmp3, y = tmp4, the character in A)
	jsr _gotoxy
	pla
_cputc:
	cmp #$0a
	beq cputc_cr
	cmp #$0d
	bne cputc_L2
	jmp newline
cputc_L2:
	cmp #$20
	bcc cputdirect
	tay
	bmi cputc_L5
	cmp #$60
	bcc cputc_L3
	and #$df
	bne cputdirect
cputc_L3:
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
cputc_L5:
	and #$7f
	cmp #$7e
	bne cputc_L6
	lda #$5e
	bne cputdirect
cputc_L6:
	ora #$40
	bne cputdirect
cputc_cr:
	lda #$00
	sta CURS_X
plot:
	ldy CURS_X
	ldx CURS_Y
	clc
	jmp PLOT

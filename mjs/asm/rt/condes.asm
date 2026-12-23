; condes  (cc65 runtime library module condes.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
donelib:
	ldy #$00
	beq condes_exit
	lda #$d1
	ldx #$91
	jmp condes
condes_exit:
	rts

!segment DATA
condes:
	sta condes_fetch1+1
	stx condes_fetch1+2
	sta condes_fetch2+1
	stx condes_fetch2+2
condes_loop:
	dey
condes_fetch1:
	lda IOBASE+12,y
	sta condes_jmpvec+2
	dey
condes_fetch2:
	lda IOBASE+12,y
	sta condes_jmpvec+1
	sty condes_index+1
condes_jmpvec:
	jsr IOBASE+12
condes_index:
	ldy #$ff
	bne condes_loop
	rts

!segment INIT
initlib:
	ldy #$00
	beq condes_exit_372e
	lda #$30
	ldx #$37
	jmp condes
condes_exit_372e:
	rts

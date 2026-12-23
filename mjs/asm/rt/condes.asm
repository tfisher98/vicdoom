; condes  (cc65 runtime library module condes.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
donelib:
	ldy #$00
	beq condes_L887c
	lda #$d1
	ldx #$91
	jmp condes
condes_L887c:
	rts

!segment DATA
condes:
	sta fetch1+1
	stx fetch1+2
	sta fetch2+1
	stx fetch2+2
loop:
	dey
fetch1:
	lda IOBASE+12,y
	sta jmpvec+2
	dey
fetch2:
	lda IOBASE+12,y
	sta jmpvec+1
	sty index+1
jmpvec:
	jsr IOBASE+12
index:
	ldy #$ff
	bne loop
	rts

!segment INIT
initlib:
	ldy #$00
	beq exit
	lda #$30
	ldx #$37
	jmp condes
exit:
	rts

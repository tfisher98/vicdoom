; makebool  (cc65 runtime library module makebool.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
boolne:
	bne ret1
	ldx #$00
	txa
	rts
booleq:
	beq ret1
	ldx #$00
	txa
	rts
boolle:
	beq ret1
boollt:
	bmi ret1
	ldx #$00
	txa
	rts
boolgt:
	beq makebool_L8be0
boolge:
	bpl ret1
makebool_L8be0:
	ldx #$00
	txa
	rts
boolule:
	beq ret1
boolult:
	bcc ret1
	ldx #$00
	txa
	rts
boolugt:
	beq makebool_L8bf0
booluge:
	bcs ret1
makebool_L8bf0:
	ldx #$00
	txa
	rts
ret1:
	ldx #$00
	lda #$01
	rts

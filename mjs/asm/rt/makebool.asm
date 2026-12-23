; makebool  (cc65 runtime library module makebool.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
boolne:
	bne makebool_ret1
	ldx #$00
	txa
	rts
booleq:
	beq makebool_ret1
	ldx #$00
	txa
	rts
boolle:
	beq makebool_ret1
boollt:
	bmi makebool_ret1
	ldx #$00
	txa
	rts
boolgt:
	beq makebool_L0
boolge:
	bpl makebool_ret1
makebool_L0:
	ldx #$00
	txa
	rts
boolule:
	beq makebool_ret1
boolult:
	bcc makebool_ret1
	ldx #$00
	txa
	rts
boolugt:
	beq makebool_L1
booluge:
	bcs makebool_ret1
makebool_L1:
	ldx #$00
	txa
	rts
makebool_ret1:
	ldx #$00
	lda #$01
	rts

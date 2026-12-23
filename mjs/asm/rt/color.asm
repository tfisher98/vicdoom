; color  (cc65 runtime library module color.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
_textcolor:
	bit MODE
	bmi color_L86b0
	ldx CHARCOLOR
	sta CHARCOLOR
	txa
	ldx #$00
	rts
color_L86b0:
	tax
	lda CHARCOLOR
	and #$f0
	ora $ce5c,x
	ldx CHARCOLOR
	sta CHARCOLOR
	txa
	and #$0f
	ldx #$00
color_vdctovic:
	ldy #$10
color_L86c3:
	cmp $ce5b,y
	beq color_L86cb
	dey
	bne color_L86c3
color_L86cb:
	tya
	rts
_bgcolor:
	bit MODE
	bmi color_L86db
	ldx VIC_BG_COLOR0
	sta VIC_BG_COLOR0
	txa
	ldx #$00
	rts
color_L86db:
	tax
	lda $ce5c,x
	pha
	ldx #$1a
	jsr CURS_OFF+59
	jsr color_vdctovic
	tay
	pla
	ldx #$1a
	jsr CURS_OFF+45
	tya
	ldx #$00
	rts
_bordercolor:
	bit MODE
	bmi color_L8701
	ldx VIC_BORDERCOLOR
	sta VIC_BORDERCOLOR
	txa
	ldx #$00
	rts
color_L8701:
	jmp return0

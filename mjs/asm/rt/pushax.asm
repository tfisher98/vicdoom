; pushax  (cc65 runtime library module pushax.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
push0:
	lda #$00
pusha0:
	ldx #$00
pushax:
	pha
	lda sp
	sec
	sbc #$02
	sta sp
	bcs pushax_L8cc8
	dec sp+1
pushax_L8cc8:
	ldy #$01
	txa
	sta (sp),y
	pla
	dey
	sta (sp),y
	rts

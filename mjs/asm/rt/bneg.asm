; bneg  (cc65 runtime library module bneg.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
bnegax:
	cpx #$00
	bne bneg_L884f
bnega:
	tax
	bne bneg_L884f
	lda #$01
	rts
bneg_L884f:
	ldx #$00
	txa
	rts

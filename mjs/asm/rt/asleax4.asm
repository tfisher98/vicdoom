; asleax4  (cc65 runtime library module asleax4.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
asleax4:
shleax4:
	stx tmp1
	ldx #$04
asleax4_L87cb:
	asl
	rol tmp1
	rol sreg
	rol sreg+1
	dex
	bne asleax4_L87cb
	ldx tmp1
	rts

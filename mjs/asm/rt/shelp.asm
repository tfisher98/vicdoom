; shelp  (cc65 runtime library module shelp.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
popsargs:
	stx tmp2
	cpx #$00
	bpl shelp_L8d0a
	jsr negax
shelp_L8d0a:
	sta ptr4
	stx ptr4+1
	jsr popax
	stx tmp1
	cpx #$00
	bpl L2
	jsr negax
L2:
	sta sreg
	stx sreg+1
	rts

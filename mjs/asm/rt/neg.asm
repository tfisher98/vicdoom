; neg  (cc65 runtime library module neg.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
negax:
	clc
	eor #$ff
	adc #$01
	pha
	txa
	eor #$ff
	adc #$00
	tax
	pla
	rts

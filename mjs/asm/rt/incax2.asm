; incax2  (cc65 runtime library module incax2.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
incax2:
	clc
	adc #$02
	bcc incax2_L88fa
	inx
incax2_L88fa:
	rts

; incaxy  (cc65 runtime library module incaxy.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
incax4:
	ldy #$04
incaxy:
	sty tmp1
	clc
	adc tmp1
	bcc incaxy_L890a
	inx
incaxy_L890a:
	rts

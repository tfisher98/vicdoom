; axlong  (cc65 runtime library module axlong.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
axulong:
	ldy #$00
	sty sreg
	sty sreg+1
	rts
axlong:
	cpx #$80
	bcc axulong
	ldy #$ff
	sty sreg
	sty sreg+1
	rts

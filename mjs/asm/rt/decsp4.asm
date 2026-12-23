; decsp4  (cc65 runtime library module decsp4.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
decsp4:
	lda sp
	sec
	sbc #$04
	sta sp
	bcc decsp4_L88ab
	rts
decsp4_L88ab:
	dec sp+1
	rts

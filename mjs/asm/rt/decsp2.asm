; decsp2  (cc65 runtime library module decsp2.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
decsp2:
	lda sp
	sec
	sbc #$02
	sta sp
	bcc decsp2_L889e
	rts
decsp2_L889e:
	dec sp+1
	rts

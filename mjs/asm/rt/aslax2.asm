; aslax2  (cc65 runtime library module aslax2.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
aslax2:
shlax2:
	stx tmp1
	asl
	rol tmp1
	asl
	rol tmp1
	ldx tmp1
	rts

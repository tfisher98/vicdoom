; aslax3  (cc65 runtime library module aslax3.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
aslax3:
shlax3:
	stx tmp1
	asl
	rol tmp1
	asl
	rol tmp1
	asl
	rol tmp1
	ldx tmp1
	rts

; aslax1  (cc65 runtime library module aslax1.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
aslax1:
shlax1:
	stx tmp1
	asl
	rol tmp1
	ldx tmp1
	rts

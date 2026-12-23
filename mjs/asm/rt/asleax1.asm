; asleax1  (cc65 runtime library module asleax1.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
asleax1:
shleax1:
	stx tmp1
	asl
	rol tmp1
	rol sreg
	rol sreg+1
	ldx tmp1
	rts

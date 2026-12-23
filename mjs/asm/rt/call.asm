; call  (cc65 runtime library module call.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
callax:
	sta ptr1
	stx ptr1+1
	jmp (ptr1)

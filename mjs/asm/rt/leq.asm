; leq  (cc65 runtime library module leq.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
toseqeax:
	jsr toslcmp
	jmp booleq

; gotoxy  (cc65 runtime library module gotoxy.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
_gotoxy:
	sta CURS_Y
	jsr popa
	sta CURS_X
	jmp plot

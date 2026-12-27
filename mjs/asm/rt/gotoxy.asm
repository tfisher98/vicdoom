; gotoxy  (cc65 runtime library module gotoxy.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
_gotoxy:
!ifopt CHARQUAD=1
	bit cqActive	; the quadrant display has no text; and it runs with the KERNAL ROM off (plot jumps into it)
	bpl cqg_gotoxy
	jmp incsp1	; the argument x
cqg_gotoxy:
!endif
	sta CURS_Y
	jsr popa
	sta CURS_X
	jmp plot

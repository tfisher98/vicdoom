; gotoxy  (cc65 runtime library module gotoxy.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
_gotoxy:
!ifopt CHARQUAD=1
	bit cqActive	; the quadrant display has no text; and it runs with the KERNAL ROM off (plot jumps into it)
	bpl cqg_gotoxy
	rts
cqg_gotoxy:
!endif
	lda tmp4	; gotoxy(x = tmp3, y = tmp4)
	sta CURS_Y
	lda tmp3
	sta CURS_X
	jmp plot

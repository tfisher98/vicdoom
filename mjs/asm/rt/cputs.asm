; cputs  (cc65 runtime library module cputs.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
_cputsxy:
!ifopt CHARQUAD=1
	bit cqActive
	bpl cqg_cputsxy
!ifopt HALFRES=1
	jmp cqPutsxy	; into the HUD
!else
	rts
!endif
cqg_cputsxy:
!endif
	sta ptr1	; cputsxy(x = tmp3, y = tmp4, the string in A:X)
	stx ptr1+1
	jsr _gotoxy
	jmp cputs_L0
_cputs:
!ifopt CHARQUAD=1
	bit cqActive
	bpl cqg_cputs
	rts
cqg_cputs:
!endif
	sta ptr1
	stx ptr1+1
cputs_L0:
	ldy #$00
cputs_L1:
	lda (ptr1),y
	beq cputs_L9
	iny
	sty tmp1
	jsr _cputc
	ldy tmp1
	bne cputs_L1
	inc ptr1+1
	bne cputs_L1
cputs_L9:
	rts

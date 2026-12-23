; popa  (cc65 runtime library module popa.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
popa:
	ldy #$00
	lda (sp),y
	inc sp
	beq popa_L8c8f
	rts
popa_L8c8f:
	inc sp+1
	rts

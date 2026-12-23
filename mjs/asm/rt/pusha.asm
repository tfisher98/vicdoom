; pusha  (cc65 runtime library module pusha.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
pusha0sp:
	ldy #$00
pushaysp:
	lda (sp),y
pusha:
	ldy sp
	beq pusha_L8cb1
	dec sp
	ldy #$00
	sta (sp),y
	rts
pusha_L8cb1:
	dec sp+1
	dec sp
	sta (sp),y
	rts

; incsp1  (cc65 runtime library module incsp1.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
incsp1:
	inc sp
	bne incsp1_L8911
	inc sp+1
incsp1_L8911:
	rts

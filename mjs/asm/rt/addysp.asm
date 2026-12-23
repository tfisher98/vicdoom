; addysp  (cc65 runtime library module addysp.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
addysp1:
	iny
addysp:
	pha
	clc
	tya
	adc sp
	sta sp
	bcc addysp_L8798
	inc sp+1
addysp_L8798:
	pla
	rts

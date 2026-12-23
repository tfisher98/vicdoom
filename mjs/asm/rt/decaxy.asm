; decaxy  (cc65 runtime library module decaxy.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
decaxy:
	sty tmp1
	sec
	sbc tmp1
	bcs decaxy_L8893
	dex
decaxy_L8893:
	rts

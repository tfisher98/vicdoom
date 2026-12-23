; decax1  (cc65 runtime library module decax1.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
decax1:
	sec
	sbc #$01
	bcs decax1_L8883
	dex
decax1_L8883:
	rts

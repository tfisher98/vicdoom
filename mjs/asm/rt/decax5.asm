; decax5  (cc65 runtime library module decax5.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment CODE
decax5:
	sec
	sbc #$05
	bcs decax5_L888a
	dex
decax5_L888a:
	rts

; callirq  (cc65 runtime library module callirq.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment DATA
callirq:
	ldy #$00
callirq_y:
	clc
callirq_L942e:
	dey
	lda _weaponSymbol,y
	sta callirq_L943f+2
	dey
	lda _weaponSymbol,y
	sta callirq_L943f+1
	sty callirq_L9444+1
callirq_L943f:
	jsr IOBASE+12
	bcs done
callirq_L9444:
	ldy #$ff
	bne callirq_L942e
done:
	rts

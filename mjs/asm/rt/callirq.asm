; callirq  (cc65 runtime library module callirq.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment DATA
callirq:
	ldy #$00
callirq_y:
	clc
callirq_loop:
	dey
	lda _weaponSymbol,y
	sta callirq_jmpvec+2
	dey
	lda _weaponSymbol,y
	sta callirq_jmpvec+1
	sty callirq_index+1
callirq_jmpvec:
	jsr IOBASE+12
	bcs callirq_done
callirq_index:
	ldy #$ff
	bne callirq_loop
callirq_done:
	rts

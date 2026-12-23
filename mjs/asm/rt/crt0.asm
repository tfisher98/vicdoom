; crt0  (cc65 runtime library module crt0.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment BSS
spsave:
	!res 1
mmusave:
	!res 1

!segment STARTUP
	!byte $01,$1c
Head:
	anc #$1c
	dcp (sp),y
	!byte $9e,$37,$31,$38,$31,$00
@Next:
	brk
	!byte $00,$20,$cc,$ff,$a9,$0e,$20,$d2
	!byte $ff,$ad,$00,$ff,$48,$a9,$0e,$8d
	!byte $00,$ff,$a2,$19,$b5,$02,$9d,$6e
	!byte $94,$ca,$10,$f8,$20,$00,$37,$68
	!byte $8d,$33,$97,$ba,$8e,$32,$97,$a9
	!byte $00,$85,$02,$a9,$98,$85,$03,$a9
	!byte $00,$f0,$18,$ad,$14,$03,$ae,$15
	!byte $03,$8d,$fe,$02,$8e,$ff,$02,$a9
	!byte $8d,$a2,$19,$78,$8d,$14,$03,$8e
	!byte $15,$03,$58
NoIRQ1:
	jsr initlib
	lda #$00
	sta FNAM_BANK
	jsr callmain
_exit:
	jsr donelib
	pha
	lda #$00
	beq NoIRQ2
	lda $02fe
	ldx $02ff
	sei
	sta IRQVec
	stx IRQVec+1
	cli
NoIRQ2:
	ldx #$19
crt0_L1c79:
	lda zpsave,x
	sta sp,x
	dex
	bpl crt0_L1c79
	pla
	sta ST
	ldx spsave
	txs
	ldx mmusave
	stx MMU_CR
	rts

!segment LOWCODE
IRQStub:
	cld
	lda MMU_CR
	pha
	lda #$0e
	sta MMU_CR
	jsr callirq
	pla
	sta MMU_CR
	jmp $02fd

!segment ZPSAVE
zpsave:
	!res 26

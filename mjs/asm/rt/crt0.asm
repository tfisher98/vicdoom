; crt0  (cc65 runtime library module crt0.o; disassembled from the original build by rtgen.mjs -- no source exists here)

!segment BSS
crt0_spsave:
	!res 1
crt0_mmusave:
	!res 1

!segment STARTUP
	!byte $01,$1c
crt0_Head:
	anc #$1c
	dcp (sp),y
	!byte $9e,$37,$31,$38,$31,$00,$00,$00
	!byte $20,$cc,$ff,$a9,$0e,$20,$d2,$ff
	!byte $ad,$00,$ff,$48,$a9,$0e,$8d,$00
	!byte $ff,$a2,$19
crt0_L1:
	lda sp,x
	sta crt0_zpsave,x
	dex
	bpl crt0_L1
	jsr zerobss
	pla
	sta crt0_mmusave
	tsx
	stx crt0_spsave
	lda #$00
	sta sp
	lda #$98
	sta sp+1
	lda #$00
	beq crt0_NoIRQ1
	lda IRQVec
	ldx IRQVec+1
	sta $02fe
	stx $02ff
	lda #$8d
	ldx #$19
	sei
	sta IRQVec
	stx IRQVec+1
	cli
crt0_NoIRQ1:
	jsr initlib
	lda #$00
	sta FNAM_BANK
	jsr callmain
_exit:
	jsr donelib
	pha
	lda #$00
	beq crt0_NoIRQ2
	lda $02fe
	ldx $02ff
	sei
	sta IRQVec
	stx IRQVec+1
	cli
crt0_NoIRQ2:
	ldx #$19
crt0_L2:
	lda crt0_zpsave,x
	sta sp,x
	dex
	bpl crt0_L2
	pla
	sta ST
	ldx crt0_spsave
	txs
	ldx crt0_mmusave
	stx MMU_CR
	rts

!segment LOWCODE
crt0_IRQStub:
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
crt0_zpsave:
	!res 26

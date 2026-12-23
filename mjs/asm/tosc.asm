; tosc -- the variants of the cc65 stack-operand helpers that read the left operand from the cell _tosc instead of from the software stack.
; An expression temporary (`jsr pushax ... jsr tossubax`) whose life contains nothing else that uses _tosc is stored into _tosc by tools/procconv.mjs (TOSC=1) and consumed by the
; _c variant: no push (44 cycles), no pop (the helper's stack reads and pointer arithmetic). The right operand is in A:X as before; results and flags are those of the originals.
; _tosc is a single cell: procconv only uses it where no other temporary and no call to a function that uses it comes between the store and the helper.
; exports: _tosc tosaddax_c tosadda0_c tossubax_c tossuba0_c tosicmp_c tosicmp0_c

!segment CODE

tosadda0_c:
	ldx #$00
tosaddax_c:
	clc
	adc _tosc
	pha
	txa
	adc _tosc+1
	tax
	pla
	rts

tossuba0_c:
	ldx #$00
tossubax_c:
	sec
	eor #$ff
	adc _tosc
	pha
	txa
	eor #$ff
	adc _tosc+1
	tax
	pla
	rts

; tosicmp: signed compare of the temporary with A:X; the flags are what the original leaves (Z when equal, N for less, by way of A = 0, 1 or $ff)
tosicmp0_c:
	ldx #$00
tosicmp_c:
	sta sreg
	stx sreg+1
	ldx _tosc
	lda _tosc+1
	sec
	sbc sreg+1
	bne tosc_L1
	cpx sreg
	beq tosc_L2
	adc #$ff
	ora #$01
tosc_L2:
	rts
tosc_L1:
	bvc tosc_L2
	eor #$ff
	ora #$01
	rts

!segment BSS

_tosc:
	!fill 2, $00

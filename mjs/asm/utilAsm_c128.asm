; utilAsm_c128  (translated from utilAsm_c128.s by ca65tr.mjs)
; exports: intToAsc _addKeyCard _keyCardColor _resetKeyCard _haveKeyCard _setObjForMobj _objForMobj _mobjForObj
; imports: addysp sp sreg _P_Random _readInput _getControlKeys

!segment CODE






!segment CODE

intToAsc:
	ldy #$2f
	ldx #$3a
	sec
utilAsm_c128_u1:
	iny
	sbc #100
	bcs utilAsm_c128_u1
utilAsm_c128_u2:
	dex
	adc #10
	bmi utilAsm_c128_u2
	adc #$2f
	rts

!segment HICODE

keyCard:
	!byte 0
keyCardColors:
	!byte 0, 2, 5, 6
keyCardMasks:
	!byte 1, 2, 4, 8

_resetKeyCard:
	lda #0
	sta keyCard
	rts

_addKeyCard:
	ora keyCard
	sta keyCard

	tay

	ldx #3
utilAsm_c128__keyLoop:
;;;  todo todo todo
	lda #';'
;; sta $11df,x
	tya
	and keyCardMasks,x
	beq utilAsm_c128_u3
	lda keyCardColors,x
utilAsm_c128_u3:
;; sta $95df,x
	dex
	bne utilAsm_c128__keyLoop
	rts

_keyCardColor:
	tax
	lda keyCardColors,x
	rts

_haveKeyCard:
	tax
	lda keyCardMasks,x
	and keyCard
	rts

!segment CODE

objForMobj:
	!fill 21, 0
mobjForObj:
	!fill 49, 0

_setObjForMobj:
; A - mobj
; TOS - obj

; x - mobj
	tax
; y - obj
	lda _setObjForMobj_args
	tay
	sta objForMobj,x
	txa
	sta mobjForObj,y
	ldy #1
	rts

_objForMobj:
	tax
	lda objForMobj,x
	rts

_mobjForObj:
	tax
	lda mobjForObj,x
	rts




!segment BSS
; _setObjForMobj: its arguments (the image of the stack frame it used to have; the last argument first). A procedure: not recursive, not run from an interrupt.
_setObjForMobj_args:
	!fill 1, $00
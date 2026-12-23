; display_screen  (translated from display_screen.s by ca65tr.mjs)
; exports: _clearScreen _meltScreen _clearMenuArea _setupBitmap _drawBorders _eraseMessage _colorFace _drawFace _updateFace _setTextColor _print3DigitNumToScreen _print2DigitNumToScreen
; imports: addysp sp

!segment CODE




!segment CODE

charrowsize = 40
charscreenstart = $0400
charcolorstart = $d800
message1 = charscreenstart + charrowsize*14
message2 = charscreenstart + charrowsize*15
menustart = charscreenstart + charrowsize*11
facestart = charscreenstart + charrowsize*20+10
facecolorstart = charcolorstart + charrowsize*20+10
bitmaprows = 8
bitmapcols = 8
bitmapcharstart = charscreenstart + charrowsize*2 + charrowsize/2 -bitmapcols/2
bitmapcolorstart = charcolorstart + charrowsize*2 + charrowsize/2 -bitmapcols/2
firstbitmapchar = 64

!segment CODE
_eraseMessage:	; .proc _eraseMessage
	ldx #40
	lda #32
_eraseMessage_woop:
	sta message1,x
	sta message2,x
	dex
	bpl _eraseMessage_woop
	rts
			; .endproc

yyy:
	!byte 0
yyyx22:
	!byte 0
xxx:
	!byte 0
charColor:
	!byte 0

!segment HICODE
_clearScreen:	; .proc _clearScreen
	ldy #0
display_screen_u1:
	lda #32
	sta charscreenstart+0,y	; clear screen
	sta charscreenstart+$100,y
	sta charscreenstart+$200,y
	sta charscreenstart+$300,y
	lda #2
	sta charcolorstart,y
	sta charcolorstart+$100,y
	sta charcolorstart+$200,y
	sta charcolorstart+$300,y
	iny
	bne display_screen_u1
	rts
			; .endproc

!segment HICODE
_setupBitmap:	; .proc _setupBitmap
	sta charColor
	jsr _clearSecondBuffer
	jsr _copyToPrimaryBuffer

; write an 8x8 block for the graphics
; into the middle of the screen

	lda #<bitmapcharstart
	sta _setupBitmap_bitmapwritechar+1
	sta _setupBitmap_bitmapwritecolor+1
	lda #>bitmapcharstart
	sta _setupBitmap_bitmapwritechar+2
	lda #>bitmapcolorstart
	sta _setupBitmap_bitmapwritecolor+2

	lda #0
	sta yyy

_setupBitmap_outerloop:
;;  start with yyy in A
	clc
	adc #64	; first bitmap char
	ldx #0
_setupBitmap_innerloop:
_setupBitmap_bitmapwritechar:
	sta bitmapcharstart,x	; selfmod address

	tay
	lda charColor
_setupBitmap_bitmapwritecolor:
	sta bitmapcolorstart,x	; selfmod address
	tya
	clc
	adc #8	; bitmaprows
	inx
	cpx #8	; bitmapcols
	bne _setupBitmap_innerloop

	lda _setupBitmap_bitmapwritechar+1
	clc
	adc #40
	sta _setupBitmap_bitmapwritechar+1
	sta _setupBitmap_bitmapwritecolor+1
	bcc display_screen_u2
	inc _setupBitmap_bitmapwritechar+2
	inc _setupBitmap_bitmapwritecolor+2
display_screen_u2:
	inc yyy
	lda yyy
	cmp #bitmaprows
	bne _setupBitmap_outerloop
	rts
			; .endproc

!segment LOWCODE2
_clearMenuArea:	; .proc _clearMenuArea
	lda #32
	ldx #charrowsize*5-1
display_screen_u3:
	sta menustart,x
	dex
	bpl display_screen_u3
	rts
			; .endproc

!segment LOWCODE2
_drawBorders:	; .proc _drawBorders
	rts
			; .endproc

!segment LOWCODE2
textcolor:
	!byte 1
_setTextColor:	; .proc _setTextColor
	sta textcolor
	rts
			; .endproc

!segment HICODE
x40table:
	!byte 0, 40, 80, 120, 160, 200, 240
meltCount:
	!byte 0
column:
	!byte 0

_meltScreen:	; .proc _meltScreen
	sta _meltScreen_sm+1
	lda #180
	sta meltCount
_meltScreen_again:
	jsr _P_Random
	lsr
	lsr
	and #7
	sta column
	lda #1
	jsr _waitForRaster
; melt column
	ldy #6
display_screen_u4:
	lda x40table,y
	clc
	adc column
	tax
	lda bitmapcharstart,x
	sta bitmapcharstart+40,x
	dey
	bpl display_screen_u4
	ldx column
	lda #32
	sta bitmapcharstart,x
_meltScreen_sm:
	lda #0	; health
	beq display_screen_u5
	dec meltCount
	bne _meltScreen_again
	rts
display_screen_u5:
	jsr _readInput
	jsr _getControlKeys
	and #$01	; KEY_RETURN (0x80 on VIC)
	beq _meltScreen_again
	rts
			; .endproc

!segment LOWCODE2

faceColor:
	!byte 7, 3
faceChars:
	!byte 27, 28, 35, 36, 42, 43
faceOff:
	!byte 0, 1, 40, 41, 80, 81
;; .byte $c2,$c3,$d8,$d9,$ee,$ef	
changeLookTime:
	!byte 7
lookDir:
	!byte 0

_colorFace:	; .proc _colorFace
; A = godMode 0 or 1
; convert to yellow (7) or cyan (3)
	tay
	lda faceColor,y
	ldx #5
display_screen_u6:
	ldy faceOff,x
	sta facecolorstart,y
	dex
	bpl display_screen_u6
	rts
			; .endproc

_drawFace:	; .proc _drawFace
	ldx #5
display_screen_u7:
	ldy faceOff,x
	lda faceChars,x
	sta facestart,y
	dex
	bpl display_screen_u7
	rts
			; .endproc

_updateFace:	; .proc _updateFace
	dec changeLookTime
	beq display_screen_u8
	rts
display_screen_u8:
	lda lookDir
	eor #$ff
	sta lookDir
	beq display_screen_u9
	ldx #6
	ldy #40
	bne _updateFace_drawFacePart
display_screen_u9:
	ldx #12
	ldy #35
_updateFace_drawFacePart:
	stx changeLookTime
	sty facestart+40
	iny
	sty facestart+41
	rts
			; .endproc

!segment LOWCODE2
_print3DigitNumToScreen:	; .proc _print3DigitNumToScreen
; AX pos
; TOS num (char)
	sta _print3DigitNumToScreen_sm1+1
	sta _print3DigitNumToScreen_sm2+1
	txa
	sta _print3DigitNumToScreen_sm1+2
	clc
	adc #(charcolorstart-charscreenstart)/256
	sta _print3DigitNumToScreen_sm2+2

	lda _print3DigitNumToScreen_args
	jsr intToAsc
	pha
	txa
	pha
	tya
	pha

	ldy #0
display_screen_u10:
	pla
_print3DigitNumToScreen_sm1:
	sta $0400,y
	lda textcolor
_print3DigitNumToScreen_sm2:
	sta $d800,y
	iny
	cpy #3
	bne display_screen_u10

	rts
			; .endproc

_print2DigitNumToScreen:	; .proc _print2DigitNumToScreen
; AX pos
; TOS num (char)
	sta _print2DigitNumToScreen_sm1+1
	sta _print2DigitNumToScreen_sm2+1
	txa
	sta _print2DigitNumToScreen_sm1+2
	clc
	adc #(charcolorstart-charscreenstart)/256
	sta _print2DigitNumToScreen_sm2+2
	lda _print2DigitNumToScreen_args
	jsr intToAsc
	pha
	txa
	pha

	ldy #0
display_screen_u11:
	pla
_print2DigitNumToScreen_sm1:
	sta $0400,y
	lda textcolor
_print2DigitNumToScreen_sm2:
	sta $d800,y
	iny
	cpy #2
	bne display_screen_u11
	rts
			; .endproc



!segment BSS
; _print2DigitNumToScreen: its arguments (the image of the stack frame it used to have; the last argument first). A procedure: not recursive, not run from an interrupt.
_print2DigitNumToScreen_args:
	!fill 1, $00

!segment BSS
; _print3DigitNumToScreen: its arguments (the image of the stack frame it used to have; the last argument first). A procedure: not recursive, not run from an interrupt.
_print3DigitNumToScreen_args:
	!fill 1, $00
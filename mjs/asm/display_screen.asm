; display_screen  (translated from display_screen.s by ca65tr.mjs)
; exports: _setupBitmapBig _eraseBigView _clearScreen _meltScreen _clearMenuArea _setupBitmap _drawBorders _eraseMessage _colorFace _drawFace _updateFace _setTextColor _print3DigitNumToScreen _print2DigitNumToScreen
; imports: addysp sp

!segment CODE

!segment CODE

charrowsize = 40
charscreenstart = $0400
charcolorstart = $d800
!ifopt HALFRES=1
; the HUD: the three bottom rows are rows 1-3 of the text screen (the VIC reads them from bank 0 below the view: charhalf.asm); the messages are in the right half of rows 2 and 3
message1 = charscreenstart + charrowsize*2 + 20
message2 = charscreenstart + charrowsize*3 + 20
!else
message1 = charscreenstart + charrowsize*14
message2 = charscreenstart + charrowsize*15
!endif
menustart = charscreenstart + charrowsize*11
!ifopt HALFRES=1
facestart = charscreenstart + charrowsize*1+10
facecolorstart = charcolorstart + charrowsize*1+10
!else
facestart = charscreenstart + charrowsize*20+10
facecolorstart = charcolorstart + charrowsize*20+10
!endif
bitmaprows = 8
bitmapcols = 8
bitmapcharstart = charscreenstart + charrowsize*2 + charrowsize/2 -bitmapcols/2
bitmapcolorstart = charcolorstart + charrowsize*2 + charrowsize/2 -bitmapcols/2
firstbitmapchar = 64
!ifopt BIGVIEW=1
; the 16x10 character view: columns 12-27, rows 1-10 (the menus start at row 11)
bigcharstart = charscreenstart + charrowsize*1 + 12
bigcolorstart = charcolorstart + charrowsize*1 + 12
!endif

!segment CODE
_eraseMessage:	; .proc _eraseMessage
!ifopt NOHUD=1
	bit cqActive
	bpl cqg_eraseMessage
	rts
cqg_eraseMessage:
!endif
!ifopt HALFRES=1
	ldx #19	; the right half of the two rows
!else
	ldx #40
!endif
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
!ifopt CHARQUAD=1
	jsr _cq_leave
!endif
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

!ifopt BIGVIEW=1
!segment LOWCODE2

; setupBitmapBig(color): the 3D view as 16x10 characters, character code = 64 + 10*column + row (the drawing buffer is column by column)
_setupBitmapBig:
	sta charColor
	jsr _clearViewBuffer
	jsr _copyViewBuffer
	lda #<bigcharstart
	sta _setupBitmapBig_writechar+1
	sta _setupBitmapBig_writecolor+1
	lda #>bigcharstart
	sta _setupBitmapBig_writechar+2
	lda #>bigcolorstart
	sta _setupBitmapBig_writecolor+2
	lda #0
	sta yyy
_setupBitmapBig_outerloop:
	clc
	adc #firstbitmapchar
	ldx #0
_setupBitmapBig_innerloop:
_setupBitmapBig_writechar:
	sta bigcharstart,x
	tay
	lda charColor
_setupBitmapBig_writecolor:
	sta bigcolorstart,x
	tya
	clc
	adc #BV_ROWS
	inx
	cpx #BV_COLS
	bne _setupBitmapBig_innerloop
	lda _setupBitmapBig_writechar+1
	clc
	adc #40
	sta _setupBitmapBig_writechar+1
	sta _setupBitmapBig_writecolor+1
	bcc _setupBitmapBig_nocarry
	inc _setupBitmapBig_writechar+2
	inc _setupBitmapBig_writecolor+2
_setupBitmapBig_nocarry:
	inc yyy
	lda yyy
	cmp #BV_ROWS
	bne _setupBitmapBig_outerloop
	rts
!endif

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

!ifopt BIGVIEW=1
!segment LOWCODE2	; (HICODE has no room left for the larger melt)
!else
!ifopt HALFRES=1
!segment LOWCODE	; the common RAM: the melt switches to bank 1 (the code of bank 0 above $4000 is not there then)
!else
!segment HICODE
!endif
!endif
x40table:
	!byte 0, 40, 80, 120, 160, 200, 240
meltCount:
	!byte 0
column:
	!byte 0

!ifopt HALFRES=1
mlHealth:
	!byte 0
mlN:
	!byte 0
mlCol:
	!byte 0

_meltScreen:
; A - the health: 0 (dead): the view melts until RETURN is pressed, else for 180 frames (a level won). Only while the view is shown (the game mode): in the text mode it is not there to melt.
	bit cqActive
	bmi mlOn
	rts
mlOn:
; The 40 columns of the buffer the display shows run down the 40 bands (the bands' pages, bank 1; a cell's code is its pixels, whichever band it is in): each frame 12 random columns move down one band and the top
; cell of each is empty.
	sta mlHealth
	lda #180
	sta meltCount
mlFrame:
	lda #1
	jsr _waitForRaster
	lda #12
	sta mlN
mlShift:
	jsr _P_Random	; the next column: 1 to 32 along (the table's values alone leave columns out)
	lsr a
	lsr a
	lsr a
	sec
	adc mlCol
	cmp #40
	bcc mlCol_ok
	sbc #40
mlCol_ok:
	sta mlCol
	clc
	adc cqShow
	tay
	lda #$00
	sta ptr1
	sta ptr2
	lda $ff00
	pha
	lda #CQ_CFG_B1
	sta $ff00
	lda cqPageHi+39
	sta ptr2+1
	ldx #38
mlBand:
	lda cqPageHi,x
	sta ptr1+1
	lda (ptr1),y
	sta (ptr2),y
	lda ptr1+1
	sta ptr2+1
	dex
	bpl mlBand
	lda #$00
	sta (ptr2),y
	pla
	sta $ff00
	dec mlN
	bne mlShift
	lda mlHealth
	beq mlDead
	dec meltCount
	bne mlFrame
	rts
mlDead:
	jsr _readInput
	lda storedCtrlKeys
	and #$01	; KEY_RETURN
	beq mlFrame
	rts
!else
_meltScreen:
!ifopt CHARQUAD=1
	rts	; the death melt works on the bitmap view, which this display does not have (and the wait for RETURN after it goes too)
!else
	sta _meltScreen_sm+1
!ifopt BIGVIEW=1
	lda #250
!else
	lda #180
!endif
	sta meltCount
_meltScreen_again:
	jsr _P_Random
	lsr
	lsr
!ifopt BIGVIEW=1
	and #15
!else
	and #7
!endif
	sta column
	lda #1
	jsr _waitForRaster
; melt column
!ifopt BIGVIEW=1
	ldx column
	lda bigcharstart+320,x
	sta bigcharstart+360,x
	lda bigcharstart+280,x
	sta bigcharstart+320,x
	lda bigcharstart+240,x
	sta bigcharstart+280,x
	lda bigcharstart+200,x
	sta bigcharstart+240,x
	lda bigcharstart+160,x
	sta bigcharstart+200,x
	lda bigcharstart+120,x
	sta bigcharstart+160,x
	lda bigcharstart+80,x
	sta bigcharstart+120,x
	lda bigcharstart+40,x
	sta bigcharstart+80,x
	lda bigcharstart,x
	sta bigcharstart+40,x
	lda #32
	sta bigcharstart,x
!else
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
!endif
_meltScreen_sm:
	lda #0	; health
	beq display_screen_u5
	dec meltCount
	bne _meltScreen_again
	rts
display_screen_u5:
	jsr _readInput
	lda storedCtrlKeys
	and #$01	; KEY_RETURN (0x80 on VIC)
	beq _meltScreen_again
	rts
!endif
!endif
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
!ifopt NOHUD=1
	bit cqActive
	bpl cqg_colorFace
	rts
cqg_colorFace:
!endif
; A = godMode 0 or 1
; convert to yellow (7) or cyan (3)
	tay
	lda faceColor,y
!ifopt HALFRES=1
	sta cqFaceCol	; the face's top row is set by the raster IRQ (its colour RAM cells are the view's)
!endif
	ldx #5
display_screen_u6:
	ldy faceOff,x
	sta facecolorstart,y
	dex
!ifopt HALFRES=1
	cpx #1	; not the first row (faceOff 0, 1): cqFaceCol
	bne display_screen_u6
!else
	bpl display_screen_u6
!endif
	rts
			; .endproc

_drawFace:	; .proc _drawFace
!ifopt NOHUD=1
	bit cqActive
	bpl cqg_drawFace
	rts
cqg_drawFace:
!endif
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
!ifopt NOHUD=1
	bit cqActive
	bpl cqg_updateFace
	rts
cqg_updateFace:
!endif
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
!ifopt NOHUD=1
	bit cqActive
	bpl cqg_print3DigitNumToScreen
	rts
cqg_print3DigitNumToScreen:
!endif
!ifopt HALFRES=1
	bit cqActive	; in the game only the HUD's counters (the left half of its middle row) are printed: the debug counters of the original are not, and their colour RAM cells are the view's
	bpl cqg2_print3DigitNumToScreen
	cpx #$04
	bne cqg3_print3DigitNumToScreen
	cmp #$50
	bcc cqg3_print3DigitNumToScreen
	cmp #$64
	bcc cqg2_print3DigitNumToScreen
cqg3_print3DigitNumToScreen:
	rts
cqg2_print3DigitNumToScreen:
!endif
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
!ifopt NOHUD=1
	bit cqActive
	bpl cqg_print2DigitNumToScreen
	rts
cqg_print2DigitNumToScreen:
!endif
!ifopt HALFRES=1
	bit cqActive	; in the game only the HUD's counters (the left half of its middle row) are printed: the debug counters of the original are not, and their colour RAM cells are the view's
	bpl cqg2_print2DigitNumToScreen
	cpx #$04
	bne cqg3_print2DigitNumToScreen
	cmp #$50
	bcc cqg3_print2DigitNumToScreen
	cmp #$64
	bcc cqg2_print2DigitNumToScreen
cqg3_print2DigitNumToScreen:
	rts
cqg2_print2DigitNumToScreen:
!endif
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
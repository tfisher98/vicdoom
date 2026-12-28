; charhalf -- HALFRES=1 (with CHARQUAD=1 LINWALL=1): the 80x80 view as 40 bands of 4 raster lines, each band a 1K page of bank 1 of which the VIC reads 40 bytes (generators/charhalf.mjs has the map).
; The same recording as charquad.asm (_drawColumn records h and the texture column pointer, _cq_present draws all the column pairs in one pass), but the pair loop stores into the pages:
; the buffer is a choice of Y: the columns 0..39 (buffer 0) or 40..79 (buffer 1) of every page, the same code. The textures, stride tables and xlate are in the free bytes of the same pages.
;
; The pass runs with CR = $7e: bank 1, no ROM (the stride tables and the pages above $c000 are RAM), I/O still on. An interrupt vectors through bank 1's own RAM there ($fffa-$ffff, set at boot):
; cqIrqStub does what the ROM entry does ($ff17) and goes on to the game's handler at ($0314), whose exit ($ff33) restores CR.
!ifopt CHARQUAD=1
!ifopt HALFRES=1

CQ_NTEX = 26
CQ_NSET = 8
CQ_SWAP = $2e00
CQ_R = BV_ROWS / 2	; the char rows above (and below) the horizon
NB_PAGES = BV_ROWS
TN_HR = 224
CQ_CFG_B1 = $7e
CQ_CFG_B1W = $7f	; the same without I/O: RAM at $d000-$dfff
CQ_CFG_GAME = $3e	; bank 0, I/O, no ROM at all (the KERNAL mode is $0e: the KERNAL ROM over $c000-$ffff)
CQ_TEXSRC = $a000
cqPIX = $2700	; the expander's work area (shared RAM, above the IRQ tables)
cqTUA = $2720
cqTLA = $2740
cqBUA = $2760
cqBLA = $2780
cqOUT = $27a0

!segment ZEROPAGE
cqH1 = $f9
cqH2 = $fa
cqCOL = $fb
cqTCA = $fc	; 2 bytes
cqTCB = $fe	; 2 bytes
cqSRC = $f9	; the expander: 2 bytes
cqDST = $fb	; 2 bytes
cqSRC2 = $fb	; the expander: 2 bytes (the pieces' source)
cqCOLN = $fd
cqTEXN = $fe
cqR = $ff
cqBASE = $f7
cqSH = $ee
cqRP = $f9	; the overlay pass

!segment CQCODE
cqH:
	!fill 80, 0	; height of each column's wall, 0 = none (ceiling and floor only)
cqPLO:
	!fill 80, 0	; its texture column
cqPHI:
	!fill 80, $40
cqBack:
	!fill 1, 0	; the buffer the pass draws into: 0 or 40 (the first column of it in a page)
cqEnd:
	!fill 1, 0
cqActive:
	!fill 1, 0
cqTexPage:
	!gen hrtexpage
cqColLo:
	!gen hrcollo
cqColHi:
	!gen hrcolhi
cqPageHi:
	!gen hrpagehi
cqShow:
	!fill 1, 0	; the buffer the display shows (latched by the frame IRQ)
cqSave:
	!fill 6, 0	; $d011 $d012 $d016 $d018, the $dd00 bits of the VIC bank, and the CR of the KERNAL mode

!segment CQCODE2
; the pair loop, 20 rows
cqDrawPair:
!gen hrdrawpair
	rts
!segment CQCODE

; the hardware IRQ vector while CR = $7e / $7f (bank 1, no ROM): what the ROM entry ($ff17) does, then the game's handler, whose exit ($ff33) pops the CR saved here
cqIrqStub:
	pha
	txa
	pha
	tya
	pha
	lda $ff00
	pha
	lda #0
	sta $ff00
	jmp ($0314)
cqRti:
	rti

; the pass: 40 pairs into the buffer's columns, then the objects over them, then the other buffer is the one to draw next
_cq_present:
	lda $ff00
	pha
	lda #CQ_CFG_B1
	sta $ff00
	lda cqBack
	clc
	adc #40
	sta cqEnd
	ldy cqBack
cqp_l:
	sty cqCOL
	tya
	sec
	sbc cqBack
	asl
	tax
	lda cqH,x
	sta cqH1
	lda cqH+1,x
	sta cqH2
	lda cqPLO,x
	sta cqTCA
	lda cqPHI,x
	sta cqTCA+1
	lda cqPLO+1,x
	sta cqTCB
	lda cqPHI+1,x
	sta cqTCB+1
	jsr cqDrawPair
	ldy cqCOL
	iny
	cpy cqEnd
	bne cqp_l
	pla
	sta $ff00
	jsr _drawTransparentObjects	; over the walls just drawn
	lda cqBack
	sta cqShow	; the buffer just drawn is the one to show from the next frame
	eor #40
	sta cqBack
	rts

; start of a frame: no columns
_cq_clear:
	lda #0
	ldx #BV_W-1
cqk_l:
	sta cqH,x
	dex
	bpl cqk_l
	rts

; the pages empty (code 0 = background): the code runs with CR = $7e, so it is in the shared RAM
cqClearPages:
	lda $ff00
	pha
	lda #CQ_CFG_B1
	sta $ff00
	ldx #NB_PAGES-1
cqe_p:
	lda cqPageHi,x
	sta cqRP+1
	lda #0
	sta cqRP
	tay
cqe_z:
	sta (cqRP),y
	iny
	cpy #80
	bne cqe_z
	dex
	bpl cqe_p
	pla
	sta $ff00
	rts

; the vectors in bank 1's RAM, the character sets into the 3 blocks of bank 1
cqInit:
	php
	sei
	lda $ff00
	pha
	lda #CQ_CFG_B1W
	sta $ff00
	lda #<cqRti
	sta $fffa
	lda #>cqRti
	sta $fffb
	lda #<cqIrqStub
	sta $fffe
	lda #>cqIrqStub
	sta $ffff
	jsr cqInitCS
	pla
	sta $ff00
	plp
	rts

; the character sets of the three blocks of bank 1 (CR = $7f): glyph c = [U U L L U U L L], U = cqNib[c >> 4], L = cqNib[c & 15]
cqInitCS:
	lda #2
	sta cqCOLN
cqcs_d:
	ldx cqCOLN
	lda cqCsHi,x
	sta cqDST+1
	lda #0
	sta cqDST
	sta cqR
cqcs_c:
	lda cqR
	lsr
	lsr
	lsr
	lsr
	tax
	lda cqNib,x
	sta cqSH
	lda cqR
	and #$0f
	tax
	lda cqNib,x
	ldy #7
	sta (cqDST),y
	dey
	sta (cqDST),y
	ldy #3
	sta (cqDST),y
	dey
	sta (cqDST),y
	lda cqSH
	ldy #5
	sta (cqDST),y
	dey
	sta (cqDST),y
	ldy #1
	sta (cqDST),y
	dey
	sta (cqDST),y
	clc
	lda cqDST
	adc #8
	sta cqDST
	bcc cqcs_n
	inc cqDST+1
cqcs_n:
	inc cqR
	bne cqcs_c
	dec cqCOLN
	bpl cqcs_d
	rts
cqNib:
	!gen hrnib
cqCsHi:
	!byte $50, $90, $d0

; drawColumn, recorded: A = h (a byte), dc_curX (-40..39), dc_texIndex, dc_texI. The column's wall is drawn by _cq_present.
!segment CODE
_drawColumn:
	pha
	lda dc_curX
	clc
	adc #BV_HW
	tax
	pla
	sta cqH,x
	sta filled,x	; the column is taken (what testFilled and the next walls see)
	ldy dc_texIndex
	lda cqTexPage,y
	sta cqPHI,x
	lda dc_texI
	and #$0f	; a flipped object steps u below 0 (texI 254, 251, ...): the original wrapped inside its texture pair
	tay
	lda cqPHI,x
	clc
	adc cqColHi,y
	sta cqPHI,x
	lda cqColLo,y
	sta cqPLO,x
	rts

!segment LOWCODE2	; the handler runs with the CR it interrupted (the draw pass's $7e too): in the bottom 16K, which both banks share
; the hardware IRQ vectors of both banks' RAM (the game mode has no ROM, so $fffe/f are read from the bank the CPU is in): A/X = the handler. The caller has interrupts off. Clobbers A, Y
cqSetIrq:
	sta $fffe
	stx $ffff
	ldy $ff00
	pha
	lda #CQ_CFG_B1W
	sta $ff00
	pla
	sta $fffe
	stx $ffff
	sty $ff00
	rts

; the raster IRQ, straight from the vector (7 cycles of entry, then this handler: its first instruction at cycle 8-15 of line S): one a band. S = the line before the band's badline (55 + 4j for band j), and
; the IRQ is 69 cycles with the entry. The $d012 read is at about cycle 30, so it reads S; the next IRQ is S + 4 (sbx), and X = S + 4 indexes the tables (the entry of IRQ S is at S - 47 = X - 51:
; generators/charhalf.mjs). The handler's n-th cycle is cycle n + 8..15 of the line. The character set is at the same offset ($1000) in the three blocks of the VIC's memory, and its glyphs are the same,
; so $d018 and $dd00 (the page of the next band and its block, seen by the c-accesses of the badline at S + 1) may change in the middle of a line: the stores are at n = 36 and 44 = cycles 45-59. $d011
; is last, at n = 52 = cycles 61-67: YSCROLL for the badline of S + 1 and, in the first band, the switch from the hidden rows' illegal mode to text, which has to be between two lines (start of line 56).
; A and X are saved in the code (irqa, irqx), Y is not used (the last IRQ saves it for the tick)
cqIrq:
	asl $d019	; the raster flag: the read-modify-write writes the value back first
	sta irqa+1
	stx irqx+1
	lax $d012
	cpx #219
	bcs cqLast
	sbx #252	; X = S + 4
	stx $d012
	lda cqTab,x
	sta $d018
	lda cqTab+1,x
	sta $dd00
	lda cqTab+2,x
	sta $d011
irqx:
	ldx #0
irqa:
	lda #0
	rti

; the last three IRQs of the frame (X = A = $d012; the chain: ... 211, 215, then these). The rows 216-223 are a dummy row (black, the illegal mode) that makes VCBASE 40 in both buffers: at 216 a badline
; (IRQ 215), and at 220 one only in buffer 1 (cqB219: the IRQ 219's $d011, which cqFrame sets): buffer 0's row of 8 lines is a complete row, VCBASE 0 -> 40, buffer 1's two rows of 4 are not, VCBASE stays 40.
; The HUD's first row (line 224) then reads the cells 40-79 of the text screen and the colour RAM (the view's: the colour of that row is light blue, except the two cells of the face, which are set here).
; Line 219: $d011 (YSCROLL for 220) first, in the window between the lines, then the HUD's set-up in the black rows: matrix $0400 and character set $2000 ($d018), the VIC's bank 0 ($dd00 and $d506 bit 6 off),
; hires ($d016), the face's colour. Line 223: $d011 = text mode with YSCROLL 0 (badlines at 224, 232, 240 and 248, a blank row: the window ends at 250), in the window; the game's tick, and the next IRQ is at 251.
; Line 251 (the bottom border): the view's $d016, $d506 and the face's cells again, the next IRQ is the frame's first, at line 47
cqLast:
	cpx #251
	bcs cqLast2
	cpx #223
	bcs cqHud2
	lda cqB219
	ldx #223
	stx $d012
	sty cqSY
	ldy cqFaceCol
	sta $d011
	sty $d832	; the face's top row: the colour RAM cells 50 and 51 (40 + 10, 11)
	sty $d833
	lda #$19
	sta $d018
	lda cqHudDD
	sta $dd00
	lda #$08
	sta $d016
	lda #$07
	sta $d506
	ldy cqSY
	jmp irqx
cqHud2:
	lda #$18
	ldx #251
	stx $d012
	sty cqSY
	sta $d011
	jsr cqFrame
	ldy cqSY
	jmp irqx
cqLast2:
	lda #$18
	sta $d016
	lda #$47
	sta $d506
	lda #$0e
	sta $d832
	sta $d833
	lda #47
	sta $d012
	jmp irqx
cqSY:
	!byte 0
cqHudDD:
	!byte 0
cqCtr:	; the column printCentered centres on: 20, in the HUD's right half 30
	!byte 20
cqFaceCol:	; the face's colour (colorFace)
	!byte 7
cqB219:	; the $d011 of the IRQ 219
	!byte $78

; the end of the frame: the buffer to show in the next one (buffer 1: the first row of 8 lines runs on to its end, VCBASE = 40; buffer 0: a badline at 52 keeps it at 0), then the game's tick. It is not at
; the start of the frame: the tick takes a good part of a frame, which made the IRQs of the first bands late (the first rows of the view were wrong)
cqFrame:
	lda #$7c	; the top: buffer 0 keeps VCBASE at 0 with a badline at 52
	ldx #$78	; the bottom (the IRQ 219): buffer 0 lets the dummy row run its 8 lines, buffer 1 has badlines at 216 and 220
	ldy cqShow
	beq cqf_0
	lda #$78
	ldx #$7c
cqf_0:
	sta cqTab+57	; the $d011 entry of IRQ 51 (51 + 4 + 2)
	stx cqB219
	jmp playSoundIrq
!segment CODE



; boot: share the bottom 16K, the tables into bank 1 from the disk (the 8 pages $b000-$cfff), the vectors and character sets, the textures expanded into the pages
_cq_boot:
	lda #$07
	sta $d506
	lda #1
	jsr _load_bank	; the KERNAL loads into bank 1
	lda #<cq_name
	ldx #>cq_name
	jsr _load_data_file
	lda #<cq_name2
	ldx #>cq_name2
	jsr _load_data_file
	lda #0
	jsr _load_bank
	jsr cqInit
	jmp _cq_expand
cq_name2:
	!byte $50, $43, $51, $4f, $42, $4a, 0	; PCQOBJ
cq_name:
	!byte $50, $43, $51, $44, $41, $54, $41, 0	; PCQDATA

!segment HRTABS
cqTab:
	!gen hrtab
; cputsxy(x, y, s) while the quadrant display is on: the text goes into the HUD's right half. y 18 (the level name) is the HUD's first row (its colour is the view's, light blue); 14 and 16 are its second, 15 and 17
; its third. x < 20 is a column of the right half (the door messages), x >= 20 an absolute column (printCentered, centred on 30). The colour is CHARCOLOR's. The string is in the original's code: PETSCII upper case,
; screen code = char & $3f
cqPutsxy:
	sta ptr1	; (x = tmp3, y = tmp4, the string in A:X)
	stx ptr1+1
	ldx tmp4
	lda tmp3
	cmp #20
	bcs cqt_x
	adc #20	; carry clear
cqt_x:
	sta cqPX
	ldy #0	; row 0: the level name
	cpx #18
	beq cqt_r
	ldy #1
	txa
	lsr
	bcc cqt_r
	iny
cqt_r:
	sty cqPR
	lda cqRowLo,y
	clc
	adc cqPX
	sta cqps+1
	sta cqpc+1
	ldy #0
cqt_l:
	lda (ptr1),y
	beq cqt_d
	and #$3f
cqps:
	sta $0400,y
	lda cqPR
	beq cqt_n
	lda CHARCOLOR
	and #$0f
cqpc:
	sta $d800,y
cqt_n:
	iny
	tya
	clc
	adc cqPX
	cmp #40
	bcc cqt_l
cqt_d:
	rts
cqMsgKey:	; "NEED A       KEY": the colour name goes in at column 7
	!byte $4e, $45, $45, $44, $20, $41, $20, $20, $20, $20, $20, $20, $20, $4b, $45, $59, 0
cqRowLo:
	!byte $28, $50, $78	; the HUD's rows in the text screen: $0400 + 40 * 1, 2, 3
cqPX:
	!byte 0
cqPR:
	!byte 0

; (in the IRQ tables page: the main area is full)
; video on: multicolour text from bank 1's pages, the raster IRQ chain (cqIrq). The first frame shows black until the chain has run once
_cq_enter:
	lda cqActive
	jne cqe_done
	php
	sei
	lda #$80
	sta cqActive
	lda $d011
	sta cqSave
	lda $d012
	sta cqSave+1
	lda $d016
	sta cqSave+2
	lda $d018
	sta cqSave+3
	lda $dd00
	and #$fc
	sta cqSave+4
	jsr cqClearPages
	lda #$0e	; colour RAM: multicolour (bit 3), colour 6 = blue for the pattern 11
	ldx #0
cqe_c:
	sta $d800,x
	sta $d900,x
	sta $da00,x
	sta $dae8,x
	inx
	bne cqe_c
; the HUD: rows 1-3 of the text screen at $0400 (the VIC reads them from bank 0, below the view): spaces; the colour RAM of rows 2-4 white (row 1's cells are the view's: the VIC reads the same ones)
	ldx #0
	lda #32
cqe_h:
	sta $0400,x
	sta $0500,x
	sta $0600,x
	sta $0700,x
	inx
	bne cqe_h
	ldx #119
	lda #1
cqe_hc:
	sta $d850,x
	dex
	bpl cqe_hc
	lda cqSave+4
	ora #3
	sta cqHudDD
	lda #30
	sta cqCtr
	lda #0
	sta $d021
	lda #$07	; the game's colours for the bit patterns: 00 black, 01 yellow, 10 orange, 11 blue
	sta $d022
	lda #$08
	sta $d023
	lda #$18	; multicolour, 40 columns
	sta $d016
	lda $d506
	ora #$40	; the VIC reads bank 1
	sta $d506
; the $dd00 table gets the other bits of the register
	ldx #51	; the entries of the IRQs 47, 51, ... 215 (X = S + 4), $dd00 at +1
cqe_d:
	lda cqTab+1,x
	and #$03
	ora cqSave+4
	sta cqTab+1,x
	inx
	inx
	inx
	inx
	cpx #TN_HR - 1
	bne cqe_d
	lda #0
	sta cqShow
	lda #$78
	sta $d011
	lda #47
	sta $d012
	lda #$ff
	sta $d019
; the game mode: the KERNAL ROM is switched off (CR $3e: RAM everywhere, I/O on), the IRQ and NMI vectors are read from the RAM at $fffa-$ffff of the bank the CPU is in. The KERNAL mode ($0314,
; the ROM entry) stays what it was for the loads and the text screens; _cq_leave and the loaders (_load_file, _load_bank) go back to it.
	lda #<cqRti
	sta $fffa
	lda #>cqRti
	sta $fffb
	lda #<cqIrq
	ldx #>cqIrq
	jsr cqSetIrq
	lda #1
	sta $d01a
	lda $ff00
	sta cqSave+5
	lda #CQ_CFG_GAME
	sta $ff00
	plp
cqe_done:
	rts

; the text mode again (menus, summary, automap)
_cq_leave:
	lda cqActive
	jeq cqe_done
	php
	sei
	lda #0
	sta cqActive
	lda #20
	sta cqCtr
	lda cqSave+5
	sta $ff00	; the KERNAL mode: its ROM is back, and the IRQ goes by the ROM entry to $0314 (playSoundIrqV)
	lda #<cqIrqStub
	ldx #>cqIrqStub
	jsr cqSetIrq	; bank 1's vector (the boot's passes, with the ROM entry's work done by the stub)
	lda $d506
	and #$bf
	sta $d506
	lda $dd00
	ora #$03
	sta $dd00
	lda cqSave
	sta $d011
	lda cqSave+1
	sta $d012
	lda cqSave+2
	sta $d016
	lda cqSave+3
	sta $d018
	lda #$07
	sta $d022
	lda #$08
	sta $d023
	lda #$ff
	sta $d019
	plp
	jmp _clearScreen	; the colours and text of the menu

!segment CODE

!segment CQCODE2

; the transparent objects (items, barrels, corpses, lamps): one column of an object over the buffer the pair loop has just filled (_cq_present calls _drawTransparentObjects between the pass and the
; buffer swap). A = h (a byte, the same for all the columns of an object), dct_curX, dct_texIndex (the texture of the wall format: a set 26.., or 25 for the full-height one), dct_texYStart (the half: 0
; bottom-stored, 16 top-stored), dct_texYEnd (the rows of the piece), dct_texI. The wall's column format and stride tables: the object is a column of the wall's height, of which only the lower page of each
; char row is drawn (ht <= 16: it stands on the floor) or both (ht 32), over what is there where the object has colours other than 0 (generators/charhalf.mjs, the routines in bank 1: PCQOBJ).
; Two columns make a char: the even one waits for its partner (the next column of the same object), a lone one is drawn with a blank partner; cqoFlush (_drawObject_ret) draws the one that is waiting.
_drawColumnTransparent:
	cmp #0
	beq cqo_rts
	sta cqoH
	lda dct_curX
	clc
	adc #BV_HW
	sta cqoX
	lda dct_texI
	and #$0f
	tay
	ldx dct_texIndex
	lda cqColLo,y
	sta cqoL
	lda cqTexPage,x
	clc
	adc cqColHi,y
	sta cqoPg
	lda dct_texYEnd
	sta cqoHt
	ldx #2	; the routine: 0 bottom view, 1 top view, 2 both pages
	cmp #32
	bcs cqo_v
	ldx #0
	lda dct_texYStart
	cmp #16
	bcc cqo_v
	inx
cqo_v:
	stx cqoV
	lda cqoX
	lsr
	bcs cqo_odd
; an even column: what waits is drawn alone, this one waits
	jsr cqoFlush
	lda cqoX
	sta cqpX
	lda cqoL
	sta cqpL
	lda cqoPg
	sta cqpPg
	lda cqoH
	sta cqpH
	lda cqoHt
	sta cqpHt
	lda cqoV
	sta cqpV
cqo_rts:
	rts
; an odd column: the pair with the one that waits (the same object: the column before, the same height and routine), or alone
cqo_odd:
	lda cqpX
	bmi cqo_alone
	clc
	adc #1
	cmp cqoX
	bne cqo_alone
	lda cqpH
	cmp cqoH
	bne cqo_alone
	lda cqpHt
	cmp cqoHt
	bne cqo_alone
	lda cqpV
	cmp cqoV
	bne cqo_alone
	lda cqpL
	sta cqTCA
	lda cqpPg
	sta cqTCA+1
	lda cqoL
	sta cqTCB
	lda cqoPg
	sta cqTCB+1
	lda #$ff
	sta cqpX
	jmp cqoDraw
cqo_alone:
	jsr cqoFlush
	lda cqBlank
	sta cqTCA
	lda cqBlank+1
	sta cqTCA+1
	lda cqoL
	sta cqTCB
	lda cqoPg
	sta cqTCB+1
	jmp cqoDraw

; the column that waits, alone (its partner is blank); nothing waits afterwards. Called at the end of an object, and by the columns
cqoFlush:
	lda cqpX
	bmi cqf_rts
	lda cqpL
	sta cqTCA
	lda cqpPg
	sta cqTCA+1
	lda cqBlank
	sta cqTCB
	lda cqBlank+1
	sta cqTCB+1
	lda cqoH
	pha
	lda cqoHt
	pha
	lda cqoV
	pha
	lda cqoX
	pha
	lda cqpH
	sta cqoH
	lda cqpHt
	sta cqoHt
	lda cqpV
	sta cqoV
	lda cqpX
	sta cqoX
	lda #$ff
	sta cqpX
	jsr cqoDraw
	pla
	sta cqoX
	pla
	sta cqoV
	pla
	sta cqoHt
	pla
	sta cqoH
cqf_rts:
	rts

; draw the pair (cqTCA), (cqTCB) of the char column cqoX >> 1 with the routine cqoV, height cqoH, piece rows cqoHt: the rows k0 .. k1 only. k1 = the last row with a wall's pixels (2 k < h); k0 = the first
; row the piece reaches (it stands on the floor: its top is h (16 - ht) / 16 pixel rows below the horizon, k = half of that, less 1: a char row holds two pixels of different texture rows). The routine is
; entered at the row k0 and stops at an rts put over the first byte of the row k1 + 1 (restored afterwards: every row starts with ldx zp, $a6)
cqoDraw:
	lda cqoH
	sta cqH1
	lda cqoX
	lsr
	clc
	adc cqBack
	sta cqCOL
	lda cqoH
	sec
	sbc #1
	lsr
	cmp #CQ_R
	bcc cqod_a
	lda #CQ_R-1
cqod_a:
	sta cqoK1
	ldx #0
	lda cqoHt
	cmp #16
	bcs cqod_b
	lda cqoH
	lsr
	lsr
	sta cqoT	; h / 4
	lda cqoHt
	cmp #8
	bcs cqod_c
	lda cqoH	; 4 rows: h * 12 / 32 = h / 4 + h / 8
	lsr
	lsr
	lsr
	clc
	adc cqoT
	sta cqoT
cqod_c:
	ldx cqoT
	beq cqod_b
	dex
cqod_b:
	cpx cqoK1
	beq cqod_go
	bcc cqod_go
	rts	; the piece is below the last row
cqod_go:
	stx cqoK0
	ldy cqoV
	lda cqVoff,y
	sta cqoT
	clc
	adc cqoK0
	tay
	lda cqObjEL,y
	sta cqoJmp+1
	lda cqObjEH,y
	sta cqoJmp+2
	lda #<cqoDummy
	ldx #>cqoDummy
	ldy cqoK1
	cpy #CQ_R-1
	beq cqod_p	; the last row ends with an rts
	lda cqoT
	clc
	adc cqoK1
	tay
	lda cqObjEL+1,y
	ldx cqObjEH+1,y
cqod_p:
	sta cqoPat+1
	sta cqoRes+1
	stx cqoPat+2
	stx cqoRes+2
	lda $ff00
	pha
	lda #CQ_CFG_B1
	sta $ff00
	lda #$60
cqoPat:
	sta cqoDummy
	jsr cqoJmp
	lda #$a6
cqoRes:
	sta cqoDummy
	pla
	sta $ff00
	rts
cqoJmp:
	jmp cqoDummy
cqVoff:
	!byte 0, CQ_R+1, 2*(CQ_R+1)
cqObjEL:
!gen hrobjel
cqObjEH:
!gen hrobjeh
cqpX:
	!byte $ff	; the even column that waits: its screen column (a negative number: none), its column's address, height, piece rows, routine
cqpL:
	!fill 1, 0
cqpPg:
	!fill 1, 0
cqpH:
	!fill 1, 0
cqpHt:
	!fill 1, 0
cqpV:
	!fill 1, 0
cqoH:
	!fill 1, 0
cqoX:
	!fill 1, 0
cqoL:
	!fill 1, 0
cqoPg:
	!fill 1, 0
cqoHt:
	!fill 1, 0
cqoV:
	!fill 1, 0
cqoK0:
	!fill 1, 0
cqoK1:
	!fill 1, 0
cqoT:
	!fill 1, 0
cqoDummy:
	!fill 1, 0
; the top view routine's tables (page aligned, in the free end of this segment: the bank 1 routines see the bottom 16K in both banks): cqSwap[c] = c with its two nibbles exchanged (the wall format
; reads the pair of pixels of a char as the far one in the upper half and the near one in the lower, which the lower page shows the other way round), cqMasks[c] = the same for the mask of the code
	!fill CQ_SWAP-*, 0
cqSwap:
!gen hrswap
cqMasks:
!gen hrmasks
!segment CODE
!segment CODE

!endif
!endif

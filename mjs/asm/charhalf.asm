; charhalf -- HALFRES=1 (with CHARQUAD=1 LINWALL=1): the 80x80 view as 40 bands of 4 raster lines, each band a 1K page of bank 1 of which the VIC reads 40 bytes (generators/charhalf.mjs has the map).
; The same recording as charquad.asm (_drawColumn records h and the texture column pointer, _cq_present draws all the column pairs in one pass), but the pair loop stores into the pages:
; the buffer is a choice of Y: the columns 0..39 (buffer 0) or 40..79 (buffer 1) of every page, the same code. The textures, stride tables and xlate are in the free bytes of the same pages.
;
; The pass runs with CR = $7e: bank 1, no ROM (the stride tables and the pages above $c000 are RAM), I/O still on. An interrupt vectors through bank 1's own RAM there ($fffa-$ffff, set at boot):
; cqIrqStub does what the ROM entry does ($ff17) and goes on to the game's handler at ($0314), whose exit ($ff33) restores CR.
!ifopt CHARQUAD=1
!ifopt HALFRES=1

CQ_NTEX = 26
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
cqCOLN = $fd
cqTEXN = $fe
cqR = $ff
cqBASE = $f7
cqSH = $ee
cqRP = $f9	; the overlay pass
cqXP = $fb
cqTY = $fd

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

; the expander's raw texture copy (boot, CR = normal): 128 bytes from (cqSRC) in bank 0 to texture cqTEXN's slot in bank 1 (cqRaw)
cqRawCopy:
	ldx cqTEXN
	lda cqRawHi,x
	sta cqDST+1
	lda cqRawLo,x
	sta cqDST
	ldy #0
cqrc_l:
	lda (cqSRC),y
	sta cqPIX
	lda $ff00
	pha
	lda #CQ_CFG_B1
	sta $ff00
	lda cqPIX
	sta (cqDST),y
	pla
	sta $ff00
	iny
	cpy #128
	bne cqrc_l
	rts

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
	lda #0
	jsr _load_bank
	jsr cqInit
	jmp _cq_expand
cq_name:
	!byte $50, $43, $51, $44, $41, $54, $41, 0	; PCQDATA

!segment HRTABS
cqTab:
	!gen hrtab
; cputsxy(x, y, s) while the quadrant display is on: the text goes into the HUD's right half. y 18 (the level name) is the HUD's first row (its colour is the view's, light blue); 14 and 16 are its second, 15 and 17
; its third. x < 20 is a column of the right half (the door messages), x >= 20 an absolute column (printCentered, centred on 30). The colour is CHARCOLOR's. The string is in the original's code: PETSCII upper case,
; screen code = char & $3f
cqPutsxy:
	sta ptr1
	stx ptr1+1
	jsr popa
	tax
	jsr popa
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

; the transparent objects (items, barrels, corpses): one column of a piece of a sprite-sheet texture over the buffer the pair loop has just filled (_cq_present calls _drawTransparentObjects between
; the pass and the buffer swap). A = h (a byte), dct_curX, dct_texIndex, dct_texI, dct_texYStart, dct_texYEnd (the rows of the piece), dct_curY. The original drawColumnTransparent on the quadrant
; pages: rows are walked from the floor line up; the texture row starts at half a step (+ the rows cut off by the window when h > HR_HH) and goes on by the step (curY / 16: the rows are half
; as tall as the original's) until it leaves the piece; colour 0 is transparent, the other values are merged into the char codes of the pages. The work is done with CR = $7e (CQCODE2, shared RAM):
; the pages and the raw texture (a copy in the page's last 128 bytes) are in bank 1.
_drawColumnTransparent:
	cmp #$00
	beq cqo_none
	sta cqoHH
	lda dct_curY+1
	lsr
	sta cqoStep+1
	lda dct_curY
	ror
	sta cqoStep
	ldx #3
cqo_sh4:
	lsr cqoStep+1
	ror cqoStep
	dex
	bne cqo_sh4
	lda dct_texIndex
	sta cqoTex
	lda dct_texYStart
	sta cqoSY
	clc
	adc dct_texYEnd
	sta cqoLim
	lda dct_texI
	and #$0f
	sta cqoTI
	lda dct_curX
	clc
	adc #BV_HW
	sta cqoX
	jmp cqOvl
cqo_none:
	rts

!segment CQCODE2
cqOvl:
	lda $ff00
	pha
	lda #CQ_CFG_B1
	sta $ff00
	jsr cqOvlRun
	pla
	sta $ff00
	rts

cqOvlRun:
	lda cqoStep+1
	lsr
	sta cqTY+1
	lda cqoStep
	ror
	sta cqTY
	lda cqoHH
	cmp #HR_HH+1
	bcc cqor_noover
	sec
	sbc #HR_HH	; the rows cut off by the window: TY += rows * step (a sum past 16 bits draws nothing)
	sta cqoM
	lda cqoStep
	sta cqoS
	lda cqoStep+1
	sta cqoS+1
cqm_l:
	lsr cqoM
	bcc cqm_n
	clc
	lda cqTY
	adc cqoS
	sta cqTY
	lda cqTY+1
	adc cqoS+1
	sta cqTY+1
	jcs cqor_ret
cqm_n:
	lda cqoM
	beq cqm_done
	asl cqoS
	rol cqoS+1
	jcs cqor_ret
	jmp cqm_l
cqm_done:
	lda #HR_HH
	sta cqoHH
cqor_noover:
	lda cqoHH
	asl
	sta cqoRows
	clc
	lda cqoHH
	adc #HR_HH-1
	sta cqoY	; the bottom pixel row of the column: HR_HH + hh - 1
	ldx cqoTex	; the raw texture: its slot + 32 (texI >> 2)
	lda cqoTI
	and #$0c
	asl
	asl
	asl
	clc
	adc cqRawLo,x
	sta cqXP
	lda cqRawHi,x
	adc #0
	sta cqXP+1
	lda cqoTI	; which 2 bits of the byte: the mask, and how many pairs to shift down
	and #$03
	tay
	lda cqTm,y
	sta cqoTm
	tya
	eor #$03
	sta cqoSh
	lda cqoX
	lsr
	clc
	adc cqBack	; the char column in the page: + 0 or 40, the buffer
	sta cqoCh
	lda cqoX
	and #$01
	sta cqoXq
cqor_row:
	lda cqTY+1
	clc
	adc cqoSY
	jcs cqor_ret
	cmp cqoLim
	jcs cqor_ret
	tay
	lda (cqXP),y
	and cqoTm
	beq cqor_skip	; colour 0: transparent
	ldx cqoSh
	beq cqor_nosh
cqor_sh:
	lsr
	lsr
	dex
	bne cqor_sh
cqor_nosh:
	sta cqoV
	lda cqoY
	and #$01
	asl
	ora cqoXq
	sta cqoQ	; the quadrant: column & 1 | (row & 1) << 1
	asl
	asl
	ora cqoV
	tax
	lda cqSpread,x
	sta cqoBits
	lda cqoY
	lsr
	tax
	lda cqPageHi,x
	sta cqRP+1
	lda #0
	sta cqRP
	ldy cqoCh
	ldx cqoQ
	lda (cqRP),y
	and cqNotMask,x
	ora cqoBits
	sta (cqRP),y
cqor_skip:
	clc
	lda cqTY
	adc cqoStep
	sta cqTY
	lda cqTY+1
	adc cqoStep+1
	sta cqTY+1
	jcs cqor_ret
	dec cqoY
	dec cqoRows
	jne cqor_row
cqor_ret:
	rts

cqTm:
	!byte $c0, $30, $0c, $03
cqRawLo:
	!gen hrrawlo
cqRawHi:
	!gen hrrawhi
cqSpread:
	!gen cqspread
cqNotMask:
	!gen cqnotmask
cqoHH:
	!fill 1, 0
cqoStep:
	!fill 2, 0
cqoRows:
	!fill 1, 0
cqoY:
	!fill 1, 0
cqoTm:
	!fill 1, 0
cqoSh:
	!fill 1, 0
cqoX:
	!fill 1, 0
cqoCh:
	!fill 1, 0
cqoXq:
	!fill 1, 0
cqoSY:
	!fill 1, 0
cqoLim:
	!fill 1, 0
cqoV:
	!fill 1, 0
cqoQ:
	!fill 1, 0
cqoBits:
	!fill 1, 0
cqoTex:
	!fill 1, 0
cqoTI:
	!fill 1, 0
cqoM:
	!fill 1, 0
cqoS:
	!fill 2, 0
!segment CODE

!endif
!endif

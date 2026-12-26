; charquad -- CHARQUAD=1: the 3D view is the whole 40x24 character screen in multicolour text mode, 80x48 quadrant pixels (every char is 4 quadrants x 2 bits; its code is the 8 bits).
; The walls are not drawn column by column into a bitmap: drawWall (unchanged, 80 columns) calls _drawColumn, which here only RECORDS the column (its height h and a pointer to its
; texture column); _displayRenderFrame then draws all 40 column pairs in one pass (_cq_present) and flips the screen. See tools/charquad.mjs (the model) and generators/charquad.mjs.
;
; MEMORY. The MMU shares the bottom 16K between the two RAM banks (RCR $d506 = $07). Bank 1 holds the textures in column-stride form (51 bytes a column in a 64-byte slot, a texture is
; 4 pages from CQ_COLDST: column = CQ_COLDST + 1024 tex + 64 texI) and the stride tables (CQ_STRIDE) and xlate (CQ_XLATE), loaded from the disk file PCQDATA. The draw pass runs with
; CR = $4e (bank 1, KERNAL ROM visible): an IRQ goes through the ROM, which saves CR and runs the game's handler in bank 0 ($ff17 / $ff33), so nothing else is needed for interrupts.
; Everything the pass touches (this segment CQCODE at $3000, the zero page, the screens at $0400 / $2400) is in the shared area. The quadrant character set is at $2800 (CQCHARSET).
;
; Not yet: objects (monsters, items, doors' frames) are not drawn, no HUD, no text, no melt; the automap and the menus switch the video back (_cq_leave).
!ifopt CHARQUAD=1

CQ_COLDST = $4000
CQ_STRIDE = $a800
CQ_XLATE = $ae00
CQ_NTEX = 26
CQ_CFG_B1 = $4e
CQ_TEXSRC = $a000
CQ_SCR0 = $0400
CQ_SCR1 = $2400
CQ_D018_0 = $1a	; screen $0400, character set $2800
CQ_D018_1 = $9a	; screen $2400
; the expander's work area: the second screen, which is not shown yet when it runs
cqPIX = $2400
cqTUA = $2420
cqTLA = $2440
cqBUA = $2460
cqBLA = $2480
cqOUT = $24a0

!segment ZEROPAGE
; the draw pass (7 bytes) and, at boot only, the expander (the same bytes and two more). Taken out of the zero-page pool (link.mjs).
cqH1 = $f9
cqH2 = $fa
cqCOL = $fb
cqTCA = $fc	; 2 bytes
cqTCB = $fe	; 2 bytes
cqSRC = $f9	; 2 bytes
cqDST = $fb	; 2 bytes
cqCOLN = $fd
cqTEXN = $fe
cqR = $ff
cqBASE = $f7
cqSH = $ee

!segment CQCHARSET
; the 256 chars: UL = bits 7,5   UR = bits 6,4   LL = bits 3,1   LR = bits 2,0 (2 bits a quadrant)
!gen cqcharset

!segment CQCODE
cqH:
	!fill 80, 0	; height of each column's wall, 0 = none (ceiling and floor only)
cqPLO:
	!fill 80, 0	; its texture column
cqPHI:
	!fill 80, $40
cqBack:
	!fill 1, 0	; 0: the code draws into $0400 (the screen shown is $2400), 1: the other way round
cqActive:
	!fill 1, 0

; the pair loop, 12 rows of 59 cycles
cqDrawPair:
!gen cqdrawpair
	rts

; the pass: 40 pairs, then show the buffer just drawn and aim the code at the other one
_cq_present:
	lda $ff00
	pha
	lda #CQ_CFG_B1
	sta $ff00
	ldy #0
cqp_l:
	sty cqCOL
	tya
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
	cpy #40
	bne cqp_l
	pla
	sta $ff00
	lda cqBack
	bne cqp_s1
	lda #CQ_D018_0
	bne cqp_s
cqp_s1:
	lda #CQ_D018_1
cqp_s:
	sta $d018
	lda cqBack
	eor #1
	sta cqBack
!gen cqflip
	rts

; video on: multicolour text, the quadrant charset, every cell's colour RAM = $0e (multicolour bit, colour 6 = blue for the pattern 11)
_cq_enter:
	lda cqActive
	bne cqe_done
	lda #$80
	sta cqActive
	lda #0
	sta $d021
	lda #$07	; the game's colours for the bit patterns: 00 black, 01 yellow, 10 orange, 11 blue (colour RAM $0e: multicolour, colour 6)
	sta $d022
	lda #$08
	sta $d023
	lda #$0e
	ldx #0
cqe_c:
	sta $d800,x
	sta $d900,x
	sta $da00,x
	sta $dae8,x
	inx
	bne cqe_c
; the 25th row of the screens is not part of the view: ceiling colour
	lda #0
	ldx #39
cqe_r:
	sta CQ_SCR0+960,x
	sta CQ_SCR1+960,x
	dex
	bpl cqe_r
	lda cqBack
	beq cqe_b
	lda #CQ_D018_0
	bne cqe_s
cqe_b:
	lda #CQ_D018_1
cqe_s:
	sta $d018
cqe_done:
	rts

; video back to the game's text mode (menus, summary, automap)
_cq_leave:
	lda cqActive
	beq cqe_done
	lda #0
	sta cqActive
	lda #$19
	sta $d018
	lda #$07
	sta $d022
	lda #$08
	sta $d023
	jmp _clearScreen	; the text screen $0400 holds the view's char codes: blank it (and the colours)

!segment CODE

; boot: share the bottom 16K, the tables into bank 1 from the disk, the textures expanded into bank 1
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
	jmp _cq_expand
cq_name:
	!byte $50, $43, $51, $44, $41, $54, $41, 0	; PCQDATA

; drawColumn, recorded: A = h, dc_curX (-40..39), dc_texIndex, dc_texI. The column's wall is drawn by _cq_present.
_drawColumn:
	cmp #128
	bcc cqc_h
	lda #127
cqc_h:
	pha
	lda dc_curX
	clc
	adc #BV_HW
	tax
	pla
	sta cqH,x
	sta filled,x	; the column is taken (what testFilled and the next walls see)
	lda dc_texIndex
	asl
	asl
	clc
	adc #>CQ_COLDST
	sta cqPHI,x
	lda dc_texI
	and #$0f	; a flipped object steps u below 0 (texI 254, 251, ...): the original wrapped inside its texture pair, here it would run into other textures (a soldier showed a shotgun shell)
	lsr
	lsr
	clc
	adc cqPHI,x
	sta cqPHI,x
	lda dc_texI
	and #3
	lsr
	ror
	ror
	sta cqPLO,x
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

!endif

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
TN_HR = 177
CQ_CFG_B1 = $7e
CQ_CFG_B1W = $7f	; the same without I/O: RAM at $d000-$dfff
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

!segment CQCHARSET
!gen hrcharset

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
	!fill 5, 0	; $d011 $d012 $d016 $d018 and the $dd00 bits of the VIC bank

; the pair loop, 20 rows
cqDrawPair:
!gen hrdrawpair
	rts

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
	ldx #0
cqi_c:
	lda $2800,x
	sta $4000,x
	sta $8000,x
	sta $d000,x
	lda $2900,x
	sta $4100,x
	sta $8100,x
	sta $d100,x
	lda $2a00,x
	sta $4200,x
	sta $8200,x
	sta $d200,x
	lda $2b00,x
	sta $4300,x
	sta $8300,x
	sta $d300,x
	lda $2c00,x
	sta $4400,x
	sta $8400,x
	sta $d400,x
	lda $2d00,x
	sta $4500,x
	sta $8500,x
	sta $d500,x
	lda $2e00,x
	sta $4600,x
	sta $8600,x
	sta $d600,x
	lda $2f00,x
	sta $4700,x
	sta $8700,x
	sta $d700,x
	inx
	bne cqi_c
	pla
	sta $ff00
	plp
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
	ldx #TN_HR
cqe_d:
	lda cqTDD-1,x
	and #$03
	ora cqSave+4
	sta cqTDD-1,x
	dex
	bne cqe_d
	lda #0
	sta cqShow
	lda #$78
	sta $d011
	lda #40
	sta $d012
	lda #$ff
	sta $d019
	lda #<cqIrq
	sta $0314
	lda #>cqIrq
	sta $0315
	lda #1
	sta $d01a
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
	lda #<playSoundIrqV
	sta $0314
	lda #>playSoundIrqV
	sta $0315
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

!segment LOWCODE2	; CR = 0 in an IRQ: BASIC's ROM is over $4000-$bfff, so the handler is in the shared low RAM
; the raster IRQ (the vector at $0314, CR = 0): one a band. x = the raster line the handler runs in: the IRQ was set for line S, it runs in S+1 (S..S+3 with a badline's DMA)
cqIrq:
	ldx $d012
	cpx #40
	bcc cqi_ex
	cpx #217
	bcs cqi_ex
	lda cqT18-40,x
	sta $d018
	lda cqTDD-40,x
	sta $dd00
	lda cqT11-40,x
	sta $d011
	lda cqTNX-40,x
	sta $d012
	lda #$ff
	sta $d019
	cpx #44
	bcs cqi_x
	jsr cqFrame
cqi_x:
	jmp $ff33
cqi_ex:
	lda #$ff
	sta $d019
	jmp $ff33

; line 40, the frame: the buffer to show (buffer 1: the first row of 8 lines runs on to its end, VCBASE = 40; buffer 0: a badline at 52 keeps it at 0), then the game's tick
cqFrame:
	lda #$7c
	ldy cqShow
	beq cqf_0
	lda #$78
cqf_0:
	sta cqT11+9
	sta cqT11+10
	sta cqT11+11
	sta cqT11+12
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
cqT18:
	!gen hrtab18
cqTDD:
	!gen hrtabdd
cqT11:
	!gen hrtab11
cqTNX:
	!gen hrtabnx
!segment CODE

; the transparent objects: not yet
_drawColumnTransparent:
	rts

!endif
!endif

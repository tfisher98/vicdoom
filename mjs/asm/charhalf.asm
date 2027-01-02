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
CQ_WINTEX = CQ_NTEX + CQ_NSET	; the window face: the texture 1 with its middle half black (the boot expander makes it: page $0800 of bank 1)
CQ_SWAP = $2e00
CQ_R = BV_ROWS / 2	; the char rows above (and below) the horizon
NB_PAGES = BV_ROWS
TN_HR = 224
CQ_CFG_B1 = $7e
CQ_CFG_B1W = $7f	; the same without I/O: RAM at $d000-$dfff
CQ_CFG_GAME = $3e	; bank 0, I/O, no ROM at all (the KERNAL mode is $0e: the KERNAL ROM over $c000-$ffff)
CQ_TEXSRC = $a000
cqPIX = $3400	; the expander's work area (bank 0 only: in CQLOW's space, above the code that CQCODE has there)
cqTUA = $3420
cqTLA = $3440
cqBUA = $3460
cqBLA = $3480
; the colour clash's data (bank 0 only, in CQLOW's space too)
cqStg = $3500	; the staging buffer of the copy to chip B, by cell (80)
cqClP = $3550	; the clashes of a frame: the cell and the colour (CQ_CLMAX each), in the order of drawing
cqClC = $3570
cqSplitB = $3590	; the split of the buffer being drawn, in bands: $ff none
cqClN = $3591
cqFE = $3592
cqFxBest = $359f	; hsFfX: the smallest start found, and its edge
cqFxIdx = $35a0
cqnN = $35a1	; cqCheckNear: the number of edges of the actor's sector
cqLitL = $35a2	; the columns [cqLitL, cqLitR) a lit switch was drawn over (hsDrawWall; _cq_clear empties it): _cq_present makes the cells of the pairs in them whose colour is the switch texture's white
cqLitR = $35a3
cqLitP = $35a4	; the switch texture's page / 1K
cqSkyB = $02a0	; the skybox: 5 * the player's angle mod 160 (the common RAM: the routine of bank 1 reads it, cqApplyScheme sets it)
cqSkyOn = $02a1	; 1 when a wall of a sector with the skybox was marked this frame (_cq_clear empties it)
cqSkyGo = $1040	; the sky routine (bank 1's own RAM: the disk file PCQSKY, generators/sky.mjs: it returns at once when cqSkyOn is 0)
cqSkyPairGo = $1043	; the same for one pair (cqH1 cqH2 cqCOL): the window's face pass calls it (through cqoGo) after it drew a pair
cqSchemeNow = $35a5	; the colour scheme the global colours are set to ($ff: none yet: the next pass sets them)
cqObjC7 = $3593	; the colour of the object being drawn (0-7)
cqoR = $3594	; the first lit row of the object column recorded (from the top of its piece; $ff: a blank column), the waiting column's, and of the two columns of the pair being drawn
cqpR = $3595
cqRA = $3596
cqRB = $3597
cqoR0 = $3598	; the smaller of the pair's
cqmL = $3599	; the multiply of cqClash: the multiplicand, the sum, the multiplier
cqmH = $359a
cqaL = $359b
cqaH = $359c
cqrC = $359d

; The common RAM is the bottom 1K ($d506 = $04; zero page, stack, $0200-$03ff): the only RAM both banks see. Everything else the display touches from both banks is MIRRORED: the code and tables of $2400-$2fff
; are copied into bank 1 at the same addresses at boot (cqMirror: the 3K of $2400-$2fff, which hold nothing else), so an instruction after a write to $ff00 is the same byte in either bank, and an IRQ or NMI runs the copy of its handler in the bank it interrupted
; (the vectors at $fffa and $fffe are each bank's own RAM). What is MUTABLE and seen from both banks lives here, in the bytes the KERNAL never touches (mjs/lowprobe.mjs: $0200-$02a1, $02be-$0313, $0336-$0361,
; $0377-$03ff; it uses $02a2-$02bd, the vectors $0314-$0335 it calls through, and $0362 $036c $0376): the pass's cells, and the few variables the handlers share with the game.
cqH = $0200	; height of each column's wall, 0 = none (ceiling and floor only): 80 bytes
cqPLO = $0250	; its texture column: 80
cqPHI = $02be	; (80, to $030d)
; THE ROWS OF A PAIR (windows, and the rows that hold nothing): the pair loop runs from the outermost row (floor and ceiling) in to the horizon and its rows do not depend on one another, so the pass draws only the rows 0 .. m-1 of a pair
; (a late entry: the pair routines are bank 1's own RAM, built by generators/charhalf.mjs hrPairxImage: there is no room in the mirrored block): cqDrawPairW, called with Y = the pair's cell, takes m from cqREa (the window's pairs: the walk
; sets it, and the face pass writes the others) or from the walls (the taller column's (h + 1) / 2) and what the buffer holds (cqFnb). A window's face pass calls a range through cqoGo.
cqWin = $030e	; 1 in a frame with a window (hsWindow sets it, _drawSpans clears it): the pair routine tests cqREa
cqFrames = $030f	; the display frames since the chain started (cqFrame counts them at the IRQ 227), and the count at the last buffer swap, and the fewest frames a picture is shown (4 PAL, 5 NTSC: 12.5 and 12 pictures a second at most): _cq_present waits for them before it swaps
cqT0 = $0311
cqMinF = $0312
cqRn = $0310	; cqDrawPairW's scratch
cqRows = $0d00	; per height (256, bank 1's own RAM, made by the boot expander from generators/charhalf.mjs hrrows): 4 * the rows of a pair a column of that height fills (the stride rows' outermost nonblank one + 1): the offset of the entry in cqDrawPairW's jump table
cqFnb = $0c00	; per cell (80, bank 1's own RAM): 4 * the rows of the pair, from the horizon, that the buffer may hold something in: set by the pair's draw, by the objects and the face pass (all rows); cleared with the pages
cqREa = $0336	; per pair (40): the rows of a window's pair the first sweep draws, $ff for any other pair; kept for the frame (the face pass reads it): _drawSpans puts $ff in all of them after a frame that had a window (to $0361)
!gen hrpairxeq
CQV = $03b3	; below it, $0377-$03b2: the code of CQCOMMON
cqOUT = CQV	; the expander's column, 51 bytes (it is stored into bank 1 from here)
cqBack = CQV + 51	; the buffer the pass draws into: 0 or 40 (the first column of it in a page)
cqEnd = CQV + 52
cqShow = CQV + 53	; the buffer the display shows (latched by the frame IRQ)
cqLatN = CQV + 54	; the latch of the timer: the period of 8 lines, and the short one of the frame's end (words)
cqLatS = CQV + 56
cqHudDD = CQV + 58
cqD52 = CQV + 61	; the $d011 of the IRQ 51 (line 52: buffer 0 has a badline there, buffer 1 not)
cqoEnt = CQV + 62	; the object routine's entry and the address its rts goes over (cqoGo): words
cqoEnd = CQV + 64
cqSave = CQV + 66	; $d011 $d012 $d016 $d018, the $dd00 bits of the VIC bank, and the CR of the KERNAL mode (6 bytes, to $03fa)
cqNO = CQV + 72	; the glyph set wanted: 0 = the 3D view's, 16 = the automap's (its offset in cqNib)
cqNow = CQV + 73	; the one the three character sets of bank 1 hold
cqJmp = cqMirror	; the IRQ vector of the game mode (both banks): a jmp in the common RAM, its operand set by each handler to the next one (the boot's copy of the mirrored RAM, cqMirror, is done with by then)
cqCol = CQV + 74	; the colour RAM cells of the view and of the HUD's first row (the level name): $0e (multicolour with the colour blue / light blue in the HUD) or $01 (the automap: white, not multicolour)
; The colour of a column pair: the colour RAM cell of the char column is the colour of the pattern 11 (8 + the colour), chosen by the texture drawn in it. The VIC reads the cells 0-39 for buffer 0 and 40-79 for buffer 1 (its VCBASE
; is 40) and the HUD's rows 80, 120, 160, so each buffer has its own cells and the pass writes the ones of the buffer it draws (cqCOL, the column + 0 or 40): nothing is copied

; The colour clash of a transparent object over a wall (or an object) of another colour in the same column pair, partly solved with the C128's SECOND colour RAM chip: the port $01's bit 0 is the chip the CPU sees at $d800 and bit 1 the chip the VIC
; shows (measured in VICE: build/colorbank.mjs; the port is $73 at the boot: both 1: chip 1 = A, the one everything uses; chip 0 = B). The cells of a clash are written to B only (cqFlushB, after the drawing: B is a copy of A's cells of the buffer drawn with the
; clashes' colours over them, staged in cqStg so that the chips are never accessed between two port writes), the VIC is switched to B by a raster IRQ (cqIrqSpl) from the band of the highest top of a clashing object on, and back to A before the HUD (IRQ 219).
; The split, in bands (0-39, >= 40: none), is made while drawing (cqSplitB), kept per buffer (cqSplS0/1) and latched with the buffer to show (cqFrame: the IRQ's line and vector).
CQ_CLMAX = 32	; the clashes of a frame that are kept (more: the object's colour goes over the wall's in A, as without B)
cqSplS0 = cqJmp + 3	; the split of buffer 0 and of buffer 1 (the common RAM that was cqMirror's code: free after the boot)
cqSplS1 = cqJmp + 4
cqSplVec = cqJmp + 5	; the IRQ 51's next: the split's IRQ or the IRQ 210, and the line of it (53 + 4 * the band: the line after the badline of the band before)
cqSplRas = cqJmp + 6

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

!segment CODE
cqActive:
	!fill 1, 0
cqSvPcr:
	!fill 2, 0	; PCRA and PCRB as the KERNAL had them
cqTexPage:
	!gen hrtexpage
cqColLo:
	!gen hrcollo
cqColHi:
	!gen hrcolhi
cqTypeCol:	; the colour RAM cell (multicolour, 8 + the colour of the pattern 11) per object type: red, the armors green and cyan, the health kit white (generators/charhalf.mjs)
	!gen hrtypecol
cqObjCol:	; the cell of the object being drawn (_drawObject sets it: its type's)
	!fill 1, 0
!segment CQMIR
cqPageHi:
	!gen hrpagehi

!segment CQCODE2
; the pair loop, 20 rows
cqDrawPair:
!gen hrdrawpair
	rts
!segment CQMIR


!segment CQCODE2
; the pass: 40 pairs into the buffer's columns, then the objects over them, then the other buffer is the one to draw next
_cq_present:
	sta $ff02	; the bank 1 configuration (PCRB, set by _cq_enter: $7e): one store, whatever the register holds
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
	ldx cqH2	; the colour RAM cell of the pair (the buffer's own): the colour of the texture of its right column; if the right has no wall or its texture has no colour of its own ($08: no pixel of the pattern 11), the left's; else $08 (colour 0, still multicolour)
	beq cqp_a
	lsr
	lsr	; the texture's page / 1K
	tax
	lda cqPgCol,x
	cmp #$09
	bcs cqp_s
cqp_a:
	ldx cqH1
	beq cqp_e
	lda cqTCA+1
	lsr
	lsr
	tax
	lda cqPgCol,x
	cmp #$09
	bcs cqp_s
cqp_e:
	lda #$08
cqp_s:
	sta $d800,y
cqp_jsr:
!ifopt FNB=1
	jsr cqDrawPairW
!else
	jsr cqDrawPair	; FNB=0 (timing comparisons only: no window may be in view): every pair draws all its rows, as before cqFnb
!endif
	ldy cqCOL
	iny
	cpy cqEnd
	bne cqp_l
	jsr cqSkyGo	; the skybox over the ceiling (scheme 3)
	sta $ff01	; the game mode again (PCRA $3e)
	jsr cqLitCells
	jsr _drawTransparentObjects	; over the walls just drawn
	lda cqSplitB	; a clash: chip B gets this buffer's cells (A's, the clashes' colours over them)
	cmp #40
	bcs cqp_nf
	jsr cqFlushB
cqp_nf:
	lda cqBack	; the split of the buffer drawn is shown with it
	beq cqp_s0
	lda cqSplitB
	sta cqSplS1
	jmp cqp_sd
cqp_s0:
	lda cqSplitB
	sta cqSplS0
cqp_sd:
!ifopt PACE=1
cqp_w:	lda cqFrames	; the picture before this one has been shown long enough? (the next one was drawn meanwhile, into the buffer that is not shown)
	sec
	sbc cqT0
	cmp cqMinF
	bcc cqp_w
	lda cqFrames
	sta cqT0
!endif
cqp_fl:	lda cqBack	; (the swap: tests/test-pace.mjs hooks it)
	sta cqShow	; the buffer just drawn is the one to show from the next frame
	eor #40
	sta cqBack
	rts

!segment CODE
; The colour schemes: the global colours of the view ($d021 the background, the pattern 00; $d022 the pattern 01; $d023 the pattern 10; the pattern 11 is the cell's own), set by the scheme of the sector the player is in (the level's
; secColor[sector], 0-2; a number over 2 is the scheme 0). 0: black, yellow, blue (the game's own) 1: black, light gray, blue 2: dark gray, light green, green. The colours are the VIC's: 0 black, 5 green, 6 blue, 7 yellow, 11 dark gray, 13 light green, 15 light gray.
cqSchemes:
	!byte 0, 7, 6
	!byte 0, 15, 6
	!byte 11, 13, 5	; 2: dark gray, light green, green, with the skybox (the sky is the pattern 10: green)
	!byte 0, 7, 6	; 3: the scheme 0's colours, with the skybox (the sky is drawn over the ceiling: generators/sky.mjs)
; called before the pass (_displayRenderFrame, the game mode): the scheme of the player's sector (a number over 3 is the scheme 0) sets the global colours when it is not the last one's; and cqSkyB, the skybox's base:
; 5 * the player's angle mod 160 (a turn is 64 angles: 5 * (angle & 31) is the same, and under 160). Which walls have a sky over them is not the player's sector's business but the sector of each wall's:
; hsDrawWall marks the pairs (cqREa $fe), the face pass of a window the opening (see hrwalls.asm), and cqSkyOn, which _cq_clear empties, says any sky was marked. Clobbers A X
cqApplyScheme:
	lda _playera
	and #$1f
	sta cqLitP
	asl
	asl
	adc cqLitP	; (no carry: under 128 after the two shifts, and the sum under 160)
	sta cqSkyB
	ldx _playerSector
	lda secColor,x
	cmp #4
	bcc cqas_c
	lda #0
cqas_c:
	cmp cqSchemeNow
	beq cqas_x
	sta cqSchemeNow
	sta cqLitP
	asl
	adc cqLitP
	tax
	lda cqSchemes,x
	sta $d021
	lda cqSchemes+1,x
	sta $d022
	lda cqSchemes+2,x
	sta $d023
cqas_x:
	rts

; a lit switch was drawn (the appearance 7 is the texture 5 with its cell white): the cells of the pairs in its columns [cqLitL, cqLitR) whose colour is the texture 5's (its page: not an object or another wall in front) are white.
; Called after the pass in the game mode; clobbers A, X, Y, cqCOL, cqEnd
cqLitCells:
	lda cqLitL
	cmp cqLitR
	bcs cql_x
	lsr
	sta cqCOL
	lda cqLitR	; the pairs [L / 2, (R + 1) / 2)
	clc
	adc #1
	lsr
	sta cqEnd
	lda cqTexPage+5
	lsr
	lsr
	sta cqLitP
cql_l:
	lda cqCOL
	asl
	tax
	lda cqH+1,x	; the cell takes the colour of the right column if it has one, else the left's (as the pair loop does)
	beq cql_lf
	lda cqPHI+1,x
	lsr
	lsr
	cmp cqLitP
	beq cql_w
	tay
	lda cqPgCol,y
	cmp #$09
	bcs cql_n
cql_lf:
	lda cqH,x
	beq cql_n
	lda cqPHI,x
	lsr
	lsr
	cmp cqLitP
	bne cql_n
cql_w:
	lda cqBack
	clc
	adc cqCOL
	tay
	lda #$09
	sta $d800,y
cql_n:
	inc cqCOL
	lda cqCOL
	cmp cqEnd
	bcc cql_l
cql_x:
	rts

; the automap's buffers: the one drawn is cqBack (the mirrored cqAmClear empties it, cqAmPlot sets pixels in it), shown from the next frame
; The display takes the buffer at the frame IRQ (IRQ 227: cqFrame sets cqD52 from cqShow, the VIC shows it from line 52 of the next frame): until then the old one is still on the screen, and clearing it
; (the next update) showed. So this waits for the latch: cqD52 is $7c when buffer 0 is shown, $78 when buffer 1 is (it differs from the old value, the buffers alternate)
cqAmPresent:
	lda cqBack
	sta cqShow
	eor #40
	sta cqBack
	ldx #$7c
	lda cqShow
	beq cqamp_w
	ldx #$78
cqamp_w:
	cpx cqD52
	bne cqamp_w
	rts

; start of a frame: no columns
_cq_clear:	; cqH[0..79] = 0: x = 9..0 and the 8 strides of 10 (BV_W = 80)
	lda #$ff	; no split, no clash yet
	sta cqSplitB
	sta cqLitL
	lda #0
	sta cqClN
	sta cqLitR
	sta cqSkyOn	; no sky marked yet (hsDrawWall sets it)
	ldx #BV_W/8-1
cqk_l:
	sta cqH,x
	sta cqH+10,x
	sta cqH+20,x
	sta cqH+30,x
	sta cqH+40,x
	sta cqH+50,x
	sta cqH+60,x
	sta cqH+70,x
	dex
	bpl cqk_l
	rts

!segment CQCODE2
; the pages empty (code 0 = background): columns 0-79 of all of them (cqClr)
cqClearPages:
	ldx #BV_W-1
	lda #$ff
	sta cqEnd
	jne cqClr	; (always)

; the melt (display_screen.asm): column Y of the pages, every band's cell moves down one band (the lowest first), the top one is cleared. ptr1 and ptr2 are zero page. Clobbers A, X
cqMeltCol:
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
cqmc_b:
	lda cqPageHi,x
	sta ptr1+1
	lda (ptr1),y
	sta (ptr2),y
	lda ptr1+1
	sta ptr2+1
	dex
	bpl cqmc_b
	lda #$00
	sta (ptr2),y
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
	lda #<cqNmi
	sta $fffa
	lda #>cqNmi
	sta $fffb
	lda #<cqIrqStub
	sta $fffe
	lda #>cqIrqStub
	sta $ffff
	lda #$4c
	sta cqJmp
	lda #>cqIrq47
	sta cqJmp+2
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
	ora cqNO
	tax
	lda cqNib,x
	sta cqSH
	lda cqR
	and #$0f
	ora cqNO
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

; the glyph set cqNO (0 = the 3D view's, 16 = the automap's) into the three blocks of bank 1, unless they hold it. Called with the interrupts off and the NMIs off (_cq_enter): it takes a few frames
cqCharset:
	lda cqNO
	cmp cqNow
	beq cqch_r
	sta cqNow
	lda $ff00
	pha
	lda #CQ_CFG_B1W
	sta $ff00
	jsr cqInitCS
	pla
	sta $ff00
cqch_r:
	rts

; the automap's bitmap is the 3D view's pages: the pixel (x, y), x 0..159, y 0..79, is a bit of the code in column x >> 2 (+ cqBack) of the page of band y >> 1; the bits 7-4 of a code are the four pixels of its upper
; pixel row, 3-0 those of its lower (cqAmBit, the glyphs: cqNib + 16). The game's CR is $3e: the bank 1 part is the three instructions after the first store of $ff00 (mirrored: the same bytes in both banks)
cqAmPlot:	; X = x, Y = y: sets the pixel in the buffer cqBack. Clobbers A X Y and cqRP, cqCOLN
	txa
	lsr
	lsr
	clc
	adc cqBack
	sta cqRP
	txa
	and #3
	sta cqCOLN
	tya
	lsr	; carry = the lower pixel row
	tay
	lda cqPageHi,y
	sta cqRP+1
	lda cqCOLN
	bcc cqap_u
	ora #4
cqap_u:
	tax
	lda cqAmBit,x
	stx $ff02
	ldy #0
	ora (cqRP),y
	sta (cqRP),y
	stx $ff01
	rts
cqAmBit:
	!gen hrambit

cqAmClear:	; the buffer cqBack empty: its 40 columns of the 40 pages. Clobbers A X Y
	ldx cqBack
	dex
	stx cqEnd
	txa
	clc
	adc #40
	tax
; X = the last column, cqEnd = the one before the first: a column is one store to each of the 40 pages (abs,x: no pointer, no second register). The CR is the caller's again at the end
cqClr:
	lda $ff00
	pha
	lda #CQ_CFG_B1
	sta $ff00
	lda #0
cqac_c:
	!gen hramclear
	dex
	cpx cqEnd
	jne cqac_c
	pla
	sta $ff00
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
	sta cqH,x	; the column is taken (what testFilled and the next walls see: a height is not 0)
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

!segment CQMIR	; the handler runs with the CR it interrupted (the draw pass's $7e too): its mirror image in that bank's RAM

; The raster IRQs are a CHAIN: the vector (both banks') is cqJmp, a `jmp` in the common RAM (where cqMirror was: it is done with at boot), and each handler sets the low byte of its operand to the next
; handler: no compare of the line to find which IRQ this is (the handlers are all in one page, the high byte is set at boot: tools/irqchain.mjs checks it). The frame: 47 (frame start: DEN on, the hidden
; 8-line row at 48 in the illegal mode; the next IRQ is 51), 51, 210, 215 (the illegal mode, black, from 216), 219 (the HUD's set-up, buffer 1's YSCROLL 0), 225 (YSCROLL 4 again), 227 (the HUD's text mode: its first badline at 228), 251, and 47 again. 47 and 215 are one body, which reads its entry at X = S + 4 of
; cqTab (generators/charhalf.mjs: the stores of $d018 / $dd00 / $d011 are at cycles 45-67, $d011 last, the one that changes the mode of the line to come); X is also the next compare line (51 and 219: not any more: 215's is 219 too). The
; character set is at the same offset ($1000) in the three blocks of the VIC's memory, and its glyphs are the same, so $d018 and $dd00 (the page of the next band and its block, seen by the c-accesses of the
; badline) may change in the middle of a line.
; A (and X, in the handlers that use it) are saved in the code (irqa, irqx), Y is not used (the last IRQs save it for the tick). The handlers that use A only have their own cell (cqA51 ...).
; The stores of $d011 are where the cycles of the old, compared chain had them (the first instruction of a handler is 3 cycles later now, the jmp of cqJmp): the work that was after them (the raster flag's
; acknowledge, the face's colour) is before them, in the cycles that the compares were. $d011 makes the next line a badline and must land after the display of this line ends (cycle 56) and before cycle ~14 of the
; next: with the handler's first instruction at cycle 11-18 of line S it is at 64-71 (the IRQ 47, 215). The IRQ 227's mode store (the only timed one after the HUD's rows: the YSCROLL stores are in the IRQs 219 and 225, anywhere in their lines) has a window of more than 22 cycles
; (measured on complete frames, build/sweep3.mjs: clean from the write at cycle 54 to 76 of line 227, with 12-18 for the first instruction: the pad of 6 nops puts it at 62-68, the middle). Before: the YSCROLL store was in it and the window 9.
cqIrq215:
	sta irqa+1
	stx irqx+1
	ldx #219
	lda #<cqIrq219
	bne cqIrqG
cqIrq47:
	sta irqa+1
	stx irqx+1
	ldx #51
	lda #<cqIrq51
	bne cqIrqG	; (always, to the next instruction: the 3 cycles of the other entry's branch over this one)
cqIrqG:
	sta cqJmp+1
	stx $d012
	asl $d019
	lda cqTab,x
	sta $d018
	lda cqTab+1,x
	sta $dd00
	lda cqTab+2,x
	sta $d011
	lda #0
	sta $d030	; (IRQ 47) 1 MHz again before the first badline, at 48: the 2 MHz mode is on from the bottom border (cqIrq251) to here; at 215 this is a no-op
	lda cqLatN
	sta $dd04
	lda cqLatN+1
	sta $dd05	; (IRQ 215) the latch back to the period of 8 lines: after the underflow of the short one (line 214) and well before the next (221)
irqx:
	ldx #0
irqa:
	lda #0
	rti

; IRQ 51: the $d011 for line 52, and the NMIs on: the timer runs all the time (its phase against the raster is what the sync made), the flags of its underflows since the last frame are cleared first
cqIrq51:
	sta cqA51+1
	lda cqSplVec
	sta cqJmp+1
	asl $d019
	lda cqD52
	sta $d011
	lda $dd0d
	lda #$81
	sta $dd0d
	lda cqSplRas
	sta $d012
cqA51:
	lda #0
	rti
; IRQ 210: the NMIs off (the last pair's was at line 207; the next underflow, at 215, would break into the tail of the frame)
cqIrq210:
	sta cqA210+1
	lda #<cqIrq215
	sta cqJmp+1
	asl $d019
	lda #$01
	sta $dd0d
	lda cqLatS
	sta $dd04
	lda cqLatS+1
	sta $dd05	; the period that starts at the underflow of line 215 is the short one (NTSC: the frame is 32 periods and 455 cycles: this one is 455; PAL: the same as the others)
	lda #215
	sta $d012
cqA210:
	lda #0
	rti

; the last IRQs of the frame. The VCBASE of the HUD's rows is 80, 120, 160 in both buffers, so that the view's colour cells (0-39, 40-79) are not shared with the HUD. The view's last band (212-215) is let to run its 8
; lines, 212-219: the character row counter reaches 7 at 219 and VCBASE grows by 40, the next badline is at 220 (YSCROLL stays 4); the IRQ 215 only puts the VIC in the illegal mode (black: the bottom 4 lines of the glyphs
; are not zero for nothing: they are, so the lines 216-219 would be black anyway, but the row 220-227 shows the cells 40-79 of the band's page). Buffer 0: VCBASE 0 -> 40 (212-219) -> 80 (220-227: a complete row),
; and the IRQ 227 makes the badline at 228 with the text mode: the HUD's rows at 228, 236, 244 (the last one is cut by the window's end at 250). Buffer 1 (VCBASE 40 -> 80 at 219) must not have a second complete row:
; the IRQ 219 stores YSCROLL 0 (cqD52 is $78 for it, $7c for buffer 0: no change): no badline at 220 (the black rows are idle), the one at 224 starts the second row, the IRQ 225 stores YSCROLL 4 and the badline at 228 splits it (VCBASE stays), 227 gives the text mode. Line 219: the HUD's set-up in the black rows: matrix $0400 and
; character set $2000 ($d018), the VIC's bank 0 ($dd00 and $d506 bit 6 off), hires ($d016). Line 227: $d011 = text mode with YSCROLL 4, in the window; the game's tick, and the next IRQ is at 251. Line 251 (the
; bottom border): the view's $d016 and $d506; the next IRQ is the frame's first, at line 47
cqIrq251:
	sta cqA251+1
	lda #<cqIrq47
	sta cqJmp+1
	asl $d019
	lda #$18
	sta $d016
	lda #$44
	sta $d506
	lda #47
	sta $d012
	lda #1
	sta $d030	; 2 MHz (the C128's fast mode: the VIC shows nothing, which is all there is to see in the border) until the IRQ 47: the game's loop runs twice as fast through the lines 251-47
cqA251:
	lda #0
	rti
cqIrq219:	; (the body is out of the page of the entries: not a timed one)
	sta cqA219+1
	jmp cqHud219
cqIrq225:	; (A only) YSCROLL 4 again, for the badline at 228 (buffer 1 has had YSCROLL 0 since the IRQ 219: the badline at 224): after that badline and before 227, not timed
	sta cqA225+1
	lda #<cqIrq227
	sta cqJmp+1
	asl $d019
	lda #227
	sta $d012
	lda #$7c
	sta $d011
cqA225:
	lda #0
	rti
cqIrqSpl:	; the split (cqSplB: out of the page of the entries)
	sta cqASpl+1
	jmp cqSplB
cqIrq227:
	sta irqa+1
	stx irqx+1
	lda #<cqIrq251
	sta cqJmp+1
	asl $d019
	ldx #251
	stx $d012
	sty cqSY
	lda #$1c
	bit $ea
	nop
	nop
	nop
	nop
	nop
	nop	; (15 cycles: the store's write at 62-68 of line 227, the middle of its window 54-76: build/sweep3.mjs)
cqIrq227st:
	sta $d011
	jsr cqFrame
	ldy cqSY
	jmp irqx
cqSY:
	!byte 0
cqHud219:
	lda $01	; the VIC shows chip A again (the HUD's colours are there)
	ora #$02
	sta $01
	lda #<cqIrq225
	sta cqJmp+1
	asl $d019
	lda #225
	sta $d012
	lda cqD52	; YSCROLL for the rows after the view: buffer 0 keeps 4 (the badline at 220), buffer 1 takes 0 (no badline until 224): after the badline at 216 and before 220, not timed
	sta $d011
	lda #$19
	sta $d018
	lda cqHudDD
	sta $dd00
	lda #$08
	sta $d016
	lda #$04
	sta $d506
cqA219:
	lda #0
	rti
cqSplB:	; the body of the IRQ of the split: the VIC reads the colours from chip B (bit 1 of the port = 0) from the next badline on
	lda #<cqIrq210
	sta cqJmp+1
	asl $d019
	lda #210
	sta $d012
	lda $01
	and #$fd
	sta $01
cqASpl:
	lda #0
	rti
!segment CODE
cqCtr:	; the column printCentered centres on: 20, in the HUD's right half 30
	!byte 20

!segment CQCODEG	; (code that runs only in the game mode: CR $3e, no ROM; layout/place.json: the planner takes it for a caller that may call code under the ROM)
; The colour of the object clashes with the pair's (the cell X, in chip A): the cell and the colour go to the list of the clashes, and the split is the band of the object's top if that is higher. Carry set on return: the list is full (the caller
; stores the colour in chip A, over the other's). Keeps X. Clobbers A Y
cqClash:
	ldy cqClN
	cpy #CQ_CLMAX
	bcc cqcl_go
	rts	; full: carry is set
cqcl_go:
	lda cqoV	; the band of the pair's first lit row: the pieces of the lower pages: R + (16 - ht + r0) * h / 32 (a row of a piece is h / 32 bands; beyond the last row drawn, K1: nothing of the pair is visible);
	cmp #$02	; the full-height piece (V = 2, both pages): R - 1 - the last row (its top row is taken as lit)
	bne cqcl_lo
	lda #CQ_R-1
	sec
	sbc cqoK1
	jmp cqcl_ap
cqcl_lo:
	lda #0
	sta cqaL
	sta cqaH
	sta cqmH
	lda cqoH
	sta cqmL
	lda #16	; the piece's first lit row counts from the top of the 16 rows of the page: 16 - ht + r0 rows of h / 16 pixels
	sec
	sbc cqoHt
	clc
	adc cqoR0
	sta cqrC
cqcl_m:
	lsr cqrC
	bcc cqcl_s
	clc
	lda cqaL
	adc cqmL
	sta cqaL
	lda cqaH
	adc cqmH
	sta cqaH
cqcl_s:
	asl cqmL
	rol cqmH
	lda cqrC
	bne cqcl_m
	clc	; a band shows the row from a quarter of it on: (n * h + 8) / 32
	lda cqaL
	adc #8
	sta cqaL
	lda cqaH
	adc #0
	sta cqaH
	lda cqaL
	lsr
	lsr
	lsr
	lsr
	lsr
	sta cqmL
	lda cqaH
	asl
	asl
	asl
	ora cqmL
	cmp cqoK1
	beq cqcl_v
	bcs cqcl_k
cqcl_v:
	clc
	adc #CQ_R
cqcl_ap:
	pha
	ldy cqClN
	txa
	sta cqClP,y
	lda cqObjCol
	sta cqClC,y
	inc cqClN
	pla
	cmp cqSplitB
	bcs cqcl_k
	sta cqSplitB
cqcl_k:
	clc
cqcl_r:
	rts

; Chip B (the spare colour RAM; the VIC shows it from the split on) := chip A's cells of the buffer just drawn, the clashes' colours over them. Chip A is read into cqStg (the CPU sees A: the port's bit 0 is 1), the clashes are put over it (in the order of
; drawing: the later wins), the CPU is switched to B (bit 0 := 0: dec $01 is one instruction, so a raster IRQ that changes bit 1 in between cannot lose a change), cqStg is written, and the CPU is back on A (inc $01). Four cells a pass (the cells x, x + 10, x + 20,
; x + 30: the buffer's 40 cells, x from cqBack to cqBack + 9): 45 cycles for 4. Clobbers A X Y
cqFlushB:
	lda cqBack
	tax
	clc
	adc #10
	sta cqFE
cqfb_a:
	lda $d800,x
	sta cqStg,x
	lda $d80a,x
	sta cqStg+10,x
	lda $d814,x
	sta cqStg+20,x
	lda $d81e,x
	sta cqStg+30,x
	inx
	cpx cqFE
	bcc cqfb_a
	ldy #0
	cpy cqClN
	bcs cqfb_w
cqfb_c:
	ldx cqClP,y
	lda cqClC,y
	sta cqStg,x
	iny
	cpy cqClN
	bcc cqfb_c
cqfb_w:
	dec $01
	lda cqBack
	tax
cqfb_b:
	lda cqStg,x
	sta $d800,x
	lda cqStg+10,x
	sta $d80a,x
	lda cqStg+20,x
	sta $d814,x
	lda cqStg+30,x
	sta $d81e,x
	inx
	cpx cqFE
	bcc cqfb_b
	inc $01
	rts

; P_CheckSight's proximity rules (p_enemy.asm: its tail call): an enemy that was not drawn this frame and is not in the player's sector "sees" the player when it is close: its timeout under 10 and the distance under 10, or
; the distance under 3. That went through walls: an imp behind a door, within the melee range of 4, clawed the player standing in front of it, every other frame. It counts now only when the actor's sector is NEXT
; to the player's: an edge of it leads there, and is not a closed door (the type of the edge's texture byte is 8 or more (bit 7), doorStatus's low nibble not 0: as hrwalls' portal walk). Returns A = 1 or 0, X = 0 (as
; P_CheckSight). Clobbers Y, ptr1, ptr2
cqCheckNear:
	ldx mobjIndex
	lda mobjTimeout,x
	cmp #$0a
	bcs cqn_3
	lda _distanceFromPlayer
	cmp #$0a
	bcc cqn_adj
cqn_3:
	lda _distanceFromPlayer
	cmp #$03
	bcs cqn_no
cqn_adj:
	ldy _objIndex
	ldx objSec,y
	cpx #$ff
	beq cqn_no	; (out of the world)
	lda secNumVerts,x
	sta cqnN
	clc
	lda secBaseLo,x
	adc #<slotOther
	sta ptr1
	lda secBaseHi,x
	adc #>slotOther
	sta ptr1+1
	clc
	lda secBaseLo,x
	adc #<slotEdge
	sta ptr2
	lda secBaseHi,x
	adc #>slotEdge
	sta ptr2+1
	ldy #0
cqn_l:
	lda (ptr1),y	; the sector across the edge ($ff: a wall)
	cmp _playerSector
	bne cqn_n
	lda (ptr2),y
	tax
	lda edgeTex,x
	bpl cqn_yes	; not a door (the types 8 and up)
	lda doorStatus,x
	and #$0f
	beq cqn_yes	; open
cqn_n:
	iny
	cpy cqnN
	bcc cqn_l
cqn_no:
	ldx #0
	txa
	rts
cqn_yes:
	ldx #0
	lda #1
	rts

; hrwalls' first edge of a sector, when none starts at or before the span's first column (hsFfO ran out). The span of a portal can begin one column left of where the sector behind it does: the wall edge
; before the portal drew nothing for its last column (its ray misses it: _dwHole), and that column went on to the portal. No edge covers it, and the whole sector was dropped (14 columns of a view had no
; wall: a user's snapshot, level 4). The first edge is then the one that faces the camera (sx2 > sx1, not both ends behind it) and starts furthest left of those right of the column: the walk starts at the
; span's column with it (the edge's line is extended by the column, as the hole rule does for a wall). Found: hsFound with Y = the edge; none: hsPop. Clobbers A X Y
hsFfX:
	lda #$40	; (above every column, -64 .. 63: the signed differences below stay within a byte)
	sta cqFxBest
	lda #$ff
	sta cqFxIdx
	ldy #0
hsFx_l:
	cpy hsN
	bcs hsFx_d
	tya
	tax
	inx
	cpx hsN
	bne hsFx_1
	ldx #0
hsFx_1:
	lda xfvertCls,y
	ora xfvertCls,x
	beq hsFx_n	; both ends behind the camera
	lda xfvertScreenX,x
	sec
	sbc xfvertScreenX,y
	bmi hsFx_n	; sx2 < sx1: it faces away
	beq hsFx_n
	lda xfvertScreenX,y
	sec
	sbc hsXL
	bmi hsFx_n	; starts left of the column (hsFfO has seen those)
	lda xfvertScreenX,y
	sec
	sbc cqFxBest
	bpl hsFx_n	; not further left than the best
	lda xfvertScreenX,y
	sta cqFxBest
	sty cqFxIdx
hsFx_n:
	iny
	bne hsFx_l
hsFx_d:
	ldy cqFxIdx
	cpy #$ff
	bne hsFx_f
	jmp hsPop
hsFx_f:
	jmp hsFound

!segment CQCODE	; (the boot)
; the code under the KERNAL ROM (layout/place.json: the modules that run only in the game mode, CR $3e, where $c000-$feff is RAM), two files into bank 0: PHIGHA at $c000, PHIGHB at $e000. The KERNAL's LOAD
; stores into the RAM under its ROM. Boot only: then the expander
cqLoadHigh:
	lda #<cq_name3
	ldx #>cq_name3
	jsr _load_data_file
	lda #<cq_name4
	ldx #>cq_name4
	jsr _load_data_file
	jmp _cq_expand
cq_name3:
	!byte $50, $48, $49, $47, $48, $41, 0	; PHIGHA
cq_name4:
	!byte $50, $48, $49, $47, $48, $42, 0	; PHIGHB

!segment CQCODEG
; the first lit row of every column of every piece of the object sets (generators/charhalf.mjs hrfirstlit): [set * 32 + half * 16 + column], counted from the top of the piece's rows; $ff: a blank column
cqLit:
	!gen hrfirstlit
!segment CODE

!segment CQMIR

; the colour RAM cell of the pair per texture page, by page / 1K ($00-$3f): 8 + the colour of the pattern 11 of the texture in it (red, the demons' purple): generators/charhalf.mjs hrpgcol. Read by the pass
cqPgCol:
	!gen hrpgcol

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

; the NMI of a pair of bands, 2k and 2k + 1 (generators/charhalf.mjs hrtab): 8 lines apart, from the timer, which is started at the cycle that puts the first instruction of this handler at CQ_T0
; (31-37 with the jitter of the instruction the NMI interrupts: the stores of the pair before the badline, the wait through it, the stores after). X = $d012 = 55 + 8k indexes the entry. The first three stores
; are before the badline of band 2k at line 56 + 8k (its DMA starts at cycle 12): $d011 is last, at cycle 64-74 of the line before = the start of the badline's line, so that the hidden rows' mode ends
; between two lines; the next two reads (the ack of the timer and the entry's fourth byte) are the ones the DMA stalls (the CPU waits there until cycle 55 of the badline); then $d011 for the badline 4 lines
; on (YSCROLL 4: not before the DMA of band 2k is over) and $d018 for the band 2k + 1. $dd00 is one store for both: a pair is within a block. 62 cycles and the entry's 7.
cqNmi:
	sta nmia+1
	stx nmix+1
	ldx $d012
	lda cqTab,x
	sta $d018
	lda #$18	; $d011 with YSCROLL 0: the badline of band 2k, in text mode (the same in all the entries: hrtab). Before $dd00: the last store before the badline is at offset 34 of the NMI, not 38
	sta $d011
	lda cqTab+1,x
	sta $dd00
	lda cqTab+4,x	; (the next band's page, kept in A through the ack and the second $d011)
	ldx #$1c	; YSCROLL 4: the badline of band 2k + 1, after the DMA of the first
	cmp $dd0d	; (the ack of the timer's NMI; A is kept)
	stx $d011
	sta $d018
nmix:
	ldx #0
nmia:
	lda #0
	rti

!segment CODE
; the sync of the timer to the raster: the double raster IRQ (the second, in a line of nops, has a jitter of a cycle that the read of $d012 settles), then the timer is started CQ_SYT * 5 cycles on
CQ_SYNC = 100	; a line before one that has no badline (the hidden rows' $d011 is $78: badlines at 48 + 8n)
CQ_SYD = 9	; the delay before the compare of the line
; The tuning of the first period, CQ_SYD* (the NMIs follow the CIA 2 timer; a setting is a cycle of the NMI's start). Measured in VICE (build/nmisweep3.mjs: two frames a setting, the pixels that differ from the
; frame of an older build outside the face): the first $d011 makes the next line a badline, and if it (or the $dd00 before the badline's DMA) lands after cycle ~12 the VIC starts late and the first columns read
; the CPU's bus: a green cell at the left of the view (the colour is the instruction on the bus: cmp $dd0d = $cd $0d $dd). That is the LATE edge, far from these settings now; the EARLY edge is the second $d011
; before the badline's DMA is over (the reads cmp / ldx / stx are where the DMA stops the CPU): the picture breaks. On the 6526A, with SYD = -2 + d: NTSC is right for d <= 1 and breaks at 3, PAL is right for
; d <= 3 and breaks at 5. The old 6526 raises the timer's NMI a cycle later than the 6526A (VICE: -cia2model 0 / 1): its window is the same, one setting on. NTSC d = -1, PAL d = 0 are well inside both edges.
CQ_SYDP = -2	; PAL (d = 0): the first period as long as the others plus 2
CQ_SYDN = -3	; NTSC (d = -1): the first period 3 cycles longer (the stall of the DMA is in the reads of the handler: lda, ldx, cmp and the stx)
CQ_SYTN = 97	; NTSC (65 cycles a line; found by measuring: the badline in the loop is 43 cycles)
CQ_SYT = 106	; the delay before the start of the timer (5 cycles each): the first instruction of the NMI at cycle 30-36 of the line 55 + 8k
cqSync:	; CR = the game mode, I set. Clobbers A X Y
	lda #$7f
	sta $dd0d	; the CIA 2's interrupts off
	lda $dd0d
	lda $dd0e
	sta cqSaveCia
	lda #$00
	sta $dd0e	; the timer stopped
	lda $0a03	; the KERNAL's PAL flag: $ff PAL (63 cycles a line, 312 lines: 39 periods of 8 lines), 0 NTSC (65 cycles, 263 lines)
	bpl cqsy_n
	lda #<503
	sta cqLatN
	sta cqLatS
	lda #>503
	sta cqLatN+1
	sta cqLatS+1
	lda #CQ_SYDP
	sta cqSyD
	lda #CQ_SYT
	bne cqsy_s
cqsy_n:
	lda #<519
	sta cqLatN
	lda #>519
	sta cqLatN+1
	lda #<454
	sta cqLatS
	lda #>454
	sta cqLatS+1
	lda #CQ_SYDN
	sta cqSyD
	lda #CQ_SYTN
cqsy_s:
	sta cqSyTv
	sec
	lda cqLatN
	sbc cqSyD
	sta $dd04	; the first period is shorter by the few cycles that put the NMIs where they belong (the loop below has 5 cycles a step, and a badline in it takes 43)
	lda cqLatN+1
	sta $dd05
	lda #<cqSy1
	ldx #>cqSy1
	jsr cqSetIrq
	lda #CQ_SYNC
	sta $d012
	lda #0
	sta cqSyN
	lda #$ff
	sta $d019
	lda #1
	sta $d01a
	ldy cqSyTv
	cli
cqsy_w:
	lda cqSyN
	beq cqsy_w
	sei
	lda #<cqJmp
	ldx #>cqJmp
	jmp cqSetIrq
cqSyN:
	!byte 0
cqSyTv:
	!byte 0
cqSyD:
	!byte 0
cqSaveCia:
	!byte 0
!segment CQMIR
cqSy1:
	lda #<cqSy2
	sta $fffe
	lda #>cqSy2
	sta $ffff
	lda #CQ_SYNC+1
	sta $d012
	lda #$01
	sta $d019
	tsx
	cli
	nop
	nop
	nop
	nop
	nop
	nop
	nop
	nop
	nop
	nop
	nop
	nop
	nop
	nop
	nop
	nop
	nop
	nop
	nop
	nop
	nop
	nop
	nop
	nop
cqSy2:
	txs
	ldx #CQ_SYD
cqsy_d:
	dex
	bne cqsy_d
	bit $ea
	nop
	lda #CQ_SYNC+1
	cmp $d012
	beq cqsy_e
cqsy_e:
	nop
cqsy_t:
	dey
	bne cqsy_t
	lda #$11
	sta $dd0e	; continuous, loaded: the first underflow one period on
	lda cqLatN
	sta $dd04	; the latch is the period again
	lda #$01
	sta $d019
	sta cqSyN
	rti
!segment CQMIR

; the end of the frame: the buffer to show in the next one (buffer 1: the first row of 8 lines runs on to its end, VCBASE = 40; buffer 0: a badline at 52 keeps it at 0), then the game's tick. It is not at
; the start of the frame: the tick takes a good part of a frame, which made the IRQs of the first bands late (the first rows of the view were wrong). The tick is bank 0's code and data (the music), so
; this handler's copy goes to bank 0 for it and back (the CR it interrupted: the game's, or the pass's $7e)
cqFrame:
!ifopt PACE=1
	inc cqFrames
!endif
	lda #$7c	; buffer 0: a badline at 52 keeps VCBASE at 0, and the rows after the view keep YSCROLL 4 (the IRQ 225 stores it again)
	ldy cqShow
	beq cqf_0
	lda #$78	; buffer 1: no badline at 52 (the hidden row's 8 lines make VCBASE 40), YSCROLL 0 from the IRQ 219 on (no badline until the one at 224)
cqf_0:
	sta cqD52	; the $d011 of the IRQ 51 and the IRQ 219
	lda cqSplS0	; the split of the buffer shown: the line of its IRQ (the one after the badline of the band before) and the IRQ 51's next
	cpy #0
	beq cqf_s
	lda cqSplS1
cqf_s:
	cmp #40
	bcs cqf_n
	asl
	asl
	adc #53
	sta cqSplRas
	lda #<cqIrqSpl
	sta cqSplVec
	jmp cqf_d
cqf_n:
	lda #210
	sta cqSplRas
	lda #<cqIrq210
	sta cqSplVec
cqf_d:
	lda $ff00
	pha
	lda #CQ_CFG_GAME
	sta $ff00
	jsr playSoundIrq
	pla
	sta $ff00
	rts
!segment CODE



; boot: share the bottom 16K, the tables into bank 1 from the disk (the 8 pages $b000-$cfff), the vectors and character sets, the textures expanded into the pages
_cq_boot:
	jsr cqVarsInit
	lda #$04	; the common RAM is the bottom 1K (the KERNAL's setting too)
	sta $d506
	jsr cqMirror	; the code and tables of $2400-$2fff into bank 1, at the same addresses
	lda #1
	jsr _load_bank	; the KERNAL loads into bank 1
	lda #<cq_name
	ldx #>cq_name
	jsr _load_data_file
	lda #<cq_name2
	ldx #>cq_name2
	jsr _load_data_file
	lda #<cq_namesky
	ldx #>cq_namesky
	jsr _load_data_file
	lda #0
	jsr _load_bank
	jsr cqInit
	jmp cqLoadHigh	; (bank 0 is the KERNAL's bank again) the code that lives under the ROM, then the expander
; the cells and the variables the handlers and the pass share with the game: in the common RAM, not initialised by the loader
cqVarsInit:
	ldx #79
cqv_c:
	lda #0
	sta cqH,x
	sta cqPLO,x
	lda #$40
	sta cqPHI,x
	dex
	bpl cqv_c
	lda #0
	sta cqBack
	sta cqShow
	sta cqNO
	sta cqNow
	lda #$0e
	sta cqCol
	lda #$7c
	sta cqD52
	rts
cq_name2:
	!byte $50, $43, $51, $4f, $42, $4a, 0	; PCQOBJ
cq_namesky:
	!byte $50, $43, $51, $53, $4b, $59, 0	; PCQSKY
cq_name:
	!byte $50, $43, $51, $44, $41, $54, $41, 0	; PCQDATA

!segment HRTABS
cqTab:
	!gen hrtab
!segment CODE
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
cqMsgKey:	; "NEED A       KEY" at column 1: the colour name goes in at column 8 (vicdoom.asm)
	!byte $4e, $45, $45, $44, $20, $41, $20, $20, $20, $20, $20, $20, $4b, $45, $59, 0
cqRowLo:
	!byte $50, $78, $a0	; the HUD's rows in the text screen: $0400 + 40 * 2, 3, 4
cqPX:
	!byte 0
cqPR:
	!byte 0

!segment CQMIR
; the $dd00 entries of the table of each bank's copy of the handlers get the other bits of the register (called with CR = the game's or the KERNAL's: bank 0)
cqTabBoth:
	jsr cqTabFix
	lda $ff00
	pha
	lda #CQ_CFG_B1
	sta $ff00
	jsr cqTabFix
	pla
	sta $ff00
	rts
cqTabFix:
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
	rts
!segment CODE

; video on: multicolour text from bank 1's pages, the raster IRQ chain (cqIrq). The first frame shows black until the chain has run once
_cq_enter:
	lda cqActive
	jne cqe_done
	php
	sei
	lda #$80
	sta cqActive
	lda $d501	; the preconfiguration registers: a store to $ff01 / $ff02 is a switch to the game mode / bank 1 (the KERNAL's are put back by _cq_leave)
	sta cqSvPcr
	lda $d502
	sta cqSvPcr+1
	lda #CQ_CFG_GAME
	sta $d501
	lda #CQ_CFG_B1
	sta $d502
!ifopt PACE=1
	lda #4	; the fewest display frames of a picture: 4 on PAL (50 Hz: 12.5 pictures a second), 5 on NTSC (60 Hz: 12)
	ldx $0a03	; the KERNAL's PAL flag: $ff PAL, 0 NTSC
	bmi cqe_pa
	lda #5
cqe_pa:
	sta cqMinF
	lda cqFrames
	sta cqT0
!endif
	ldx #39	; no pair belongs to a window (the bytes are the KERNAL's page 3 before: cqREa)
	lda #$ff
cqe_rr:
	sta cqREa,x
	dex
	bpl cqe_rr
	lda #$00
	sta cqWin
	lda $01
	ora #$03	; the CPU and the VIC take colour RAM chip A
	sta $01
	lda #$ff
	sta cqSplS0
	sta cqSplS1
	lda #210
	sta cqSplRas
	lda #<cqIrq210
	sta cqSplVec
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
	jsr cqCharset	; the 3D view's glyphs, or the automap's
	lda cqCol	; colour RAM: $0e (multicolour with the colour blue in the view, until the pass sets the cells; the HUD's light blue); the automap: white, not multicolour ($01)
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
	lda cqCol	; the first HUD row (the level name): the colour of the HUD, light blue
	ldx #39
cqe_h2:
	sta $d850,x
	dex
	bpl cqe_h2
	lda cqSave+4
	ora #3
	sta cqHudDD
	lda #30
	sta cqCtr
	lda #0
	sta $d021
	lda #$07	; the colours of the bit patterns: 00 black, 01 yellow, 10 blue, 11 the cell's (red by default)
	sta $d022
	lda #$06
	sta $d023
	lda #$ff
	sta cqSchemeNow	; the pass sets the colours of the player's sector's scheme
	lda #$18	; multicolour, 40 columns
	sta $d016
	lda $d506
	ora #$40	; the VIC reads bank 1
	sta $d506
	jsr cqTabBoth	; the $dd00 table gets the other bits of the register (each bank's copy)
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
	lda #<cqNmi
	sta $fffa
	lda #>cqNmi
	sta $fffb
	lda #<cqIrq47
	sta cqJmp+1
	lda #<cqJmp
	ldx #>cqJmp
	jsr cqSetIrq
	lda #1
	sta $d01a
	lda #0
	sta $d030	; 1 MHz for the sync (the chain turns 2 MHz on in the bottom border)
	lda $ff00
	sta cqSave+5
	lda #CQ_CFG_GAME
	sta $ff00
	jsr cqSync	; the timer of the NMIs, in phase with the raster (leaves the IRQ at cqIrq47, line 47)
	lda #47
	sta $d012
	lda #$ff
	sta $d019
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
	sta $d030	; 1 MHz (the chain leaves it at 2 MHz in the border)
	lda #$7f
	sta $dd0d	; the timer's NMIs off, and the timer as it was
	lda cqSaveCia
	sta $dd0e
	lda $dd0d
	lda #0
	sta cqActive
	lda #20
	sta cqCtr
	lda cqSvPcr
	sta $d501
	lda cqSvPcr+1
	sta $d502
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
	lda #$00	; (the background, whatever the scheme of the last sector was)
	sta $d021
	lda #$07
	sta $d022
	lda #$08
	sta $d023
	lda #$ff
	sta $d019
	plp
	jmp _clearScreen	; the colours and text of the menu

!segment CODE

; the transparent objects (items, barrels, corpses, lamps): one column of an object over the buffer the pair loop has just filled (_cq_present calls _drawTransparentObjects between the pass and the
; buffer swap). A = h (a byte, the same for all the columns of an object), dct_curX, dct_texIndex (the texture of the wall format: a set 26.., or 25 for the full-height one), dct_texYStart (the half: 0
; bottom-stored, 16 top-stored), dct_texYEnd (the rows of the piece), dct_texI. The wall's column format and stride tables: the object is a column of the wall's height, of which only the lower page of each
; char row is drawn (ht <= 16: it stands on the floor) or both (ht 32), over what is there where the object has colours other than 0 (generators/charhalf.mjs, the routines in bank 1: PCQOBJ).
; Two columns make a char: the even one waits for its partner (the next column of the same object), a lone one is drawn with a blank partner; cqoFlush (_drawObject_ret) draws the one that is waiting.
_drawColumnTransparent:
	cmp #0
	bne cqo_nz
	rts
cqo_nz:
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
	lda #0	; the first lit row of this column of the piece: cqLit[the set * 32 + the half * 16 + the column] (the full-height piece, V = 2: not tabled, the top row counts as lit)
	cpx #2
	beq cqo_r
	lda dct_texIndex
	sec
	sbc #CQ_NTEX
	asl
	asl
	asl
	asl
	asl
	cpx #1
	bne cqo_h
	ora #$10
cqo_h:
	sta cqoR
	lda dct_texI
	and #$0f
	ora cqoR
	tay
	lda cqLit,y
cqo_r:
	sta cqoR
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
	lda cqoR
	sta cqpR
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
	lda cqpR
	sta cqRA
	lda cqoR
	sta cqRB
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
	lda #$ff
	sta cqRA
	lda cqoR
	sta cqRB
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
	lda cqpR
	sta cqRA
	lda #$ff
	sta cqRB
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
!ifopt HALFRES=1
	lda wnClip	; an object behind a window: no row from the pair's end row (cqREa) on
	beq cqod_nk
	lda cqCOL
	sec
	sbc cqBack
	tax
	lda cqREa,x
	cmp #CQ_R
	bcs cqod_nk
	tax
	bne cqod_k
	rts
cqod_k:
	dex
	cpx cqoK1
	bcs cqod_nk
	stx cqoK1
cqod_nk:
!endif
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
	lda cqObjCol	; $ff: the object has no colour of its own (no pixel of the pattern 11): the cell stays
	bmi cqod_nc
	lda cqRA	; the pair's first lit row: the smaller of its two columns' ($ff: a blank column); none lit: the pair's colour stays
	cmp cqRB
	bcc cqod_m
	lda cqRB
cqod_m:
	cmp #$ff
	beq cqod_nc
	sta cqoR0
	ldx cqCOL
	lda $d800,x	; the pair's colour so far (chip A, which the CPU sees): the wall's or an earlier object's; colour 0: none
	and #$07
	beq cqod_st
	eor cqObjC7
	beq cqod_nc	; the same
	jsr cqClash	; a CLASH: the object's colour goes to chip B only (cqFlushB), from the band of its top down
	bcc cqod_nc
cqod_st:
	lda cqObjCol	; the object's colour is the pair's (over nothing)
	sta $d800,x
cqod_nc:
	ldy cqoV
	lda cqVoff,y
	sta cqoT
	clc
	adc cqoK0
	tay
	lda cqObjEL,y
	sta cqoEnt
	lda cqObjEH,y
	sta cqoEnt+1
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
	sta cqoEnd
	stx cqoEnd+1
	jmp cqoGo
!segment CQCODE2
; the routine runs in bank 1 (this code is mirrored there): its entry and the byte that gets an rts are put into the instructions of the copy that runs, after the switch
cqoGo:
	sta $ff02
	lda cqoEnd
	sta cqoPat+1
	sta cqoRes+1
	lda cqoEnd+1
	sta cqoPat+2
	sta cqoRes+2
	lda cqoEnt
	sta cqoJmp+1
	lda cqoEnt+1
	sta cqoJmp+2
	lda #$60
cqoPat:
	sta cqoDummy
	jsr cqoJmp
	ldx cqCOL	; the pair may hold something in every row now
	lda #4*CQ_R
	sta cqFnb,x
	lda #$a6
cqoRes:
	sta cqoDummy
	sta $ff01
	rts
cqoJmp:
	jmp cqoDummy
cqoDummy:
	!fill 1, 0
!segment CODE
cqVoff:
	!byte 0, CQ_R+1, 2*(CQ_R+1)
cqObjEL:
!gen hrobjel
cqObjEH:
!gen hrobjeh
!gen hrrowtab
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
!segment CQCODE3
; the top view routine's tables (page aligned, in the free end of this segment: the bank 1 routines see the bottom 16K in both banks): cqSwap[c] = c with its two nibbles exchanged (the wall format
; reads the pair of pixels of a char as the far one in the upper half and the near one in the lower, which the lower page shows the other way round), cqMasks[c] = the same for the mask of the code
	!fill CQ_SWAP-*, 0
cqSwap:
!gen hrswap
cqMasks:
!gen hrmasks
!segment CQCOMMON
; the boot copy of the mirrored RAM, $2400-$2fff (the pair loop, the handlers, their tables), from bank 0 into bank 1 at the same addresses. It is in the common RAM: its instructions follow the writes of
; $ff00. Interrupts off: the game mode has no ROM, so no vector is valid in the middle of it. Zero page cqSRC, cqDST, cqCOLN
cqMirror:
	php
	sei
	lda $ff00
	pha
	lda #0
	sta cqSRC
	sta cqDST
	lda #$24
	sta cqSRC+1
	sta cqDST+1
	lda #$0c
	sta cqCOLN
cqm_p:
	ldy #0
cqm_b:
	lda #CQ_CFG_GAME
	sta $ff00
	lda (cqSRC),y
	ldx #CQ_CFG_B1
	stx $ff00
	sta (cqDST),y
	iny
	bne cqm_b
	inc cqSRC+1
	inc cqDST+1
	dec cqCOLN
	bne cqm_p
	pla
	sta $ff00
	plp
	rts
!segment CODE

!endif
!endif

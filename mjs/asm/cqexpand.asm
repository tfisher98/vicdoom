; cqexpand  (CHARQUAD, step 3) -- the boot-time expander: the game's textures (26 x 128 bytes, 16 columns x 32 rows, 2 bits a pixel, at CQ_TEXSRC in bank 0) into the column-stride form
; in bank 1 (51 bytes a column, in a 64-byte slot from CQ_COLDST: a texture is 4 pages, column c at +64 c, so no (zp),y read of a column ever crosses a page). Layout of the bytes: generators/charquad.mjs.
; The code must run from RAM that both banks see (the bottom 16K, MMU RCR $d506 = $07): it reads the texture in bank 0, builds one column at a time in a work area (also shared),
; and copies the 51 bytes into bank 1. Interrupts stay ON: with CR = $4e (bank 1, KERNAL ROM still visible, I/O visible) an IRQ goes through the ROM entry, which saves CR, forces
; CR = $00 (bank 0) for the handler and restores CR at its exit ($ff33), so the game's handler never sees bank 1.
; The caller defines: CQ_TEXSRC CQ_COLDST CQ_NTEX CQ_CFG_B1 (= $4e) and, in shared RAM: cqPIX (32) cqTUA cqTLA cqBUA cqBLA (32 each) cqOUT (51),
; zero page: cqSRC cqDST (2 each) cqCOLN cqTEXN cqR cqBASE cqSH.
; Call: jsr _cq_expand (A, X, Y clobbered; CR is saved and restored). Cost: 2.2M cycles for all 416 columns (5,300 a column; the shift loop in the unpacking is the largest part).
; Out of the file's way for the 8x8 / BIGVIEW builds: nothing here is referenced by them.

!ifopt CHARQUAD=1
!segment CQCODE

!ifopt HALFRES=1
!segment CODE
; HALFRES: the walls' textures (all but the sheets that are not walls: hrskip), then the transparent objects' sets (texture numbers 26..): the pieces of the sheets, re-anchored (generators/charhalf.mjs),
; packed in the same way. A column's 32 pixels are made in cqPIX (top row first), cqx_tail packs and stores them.
_cq_expand:
	lda #<CQ_TEXSRC
	sta cqSRC
	lda #>CQ_TEXSRC
	sta cqSRC+1
	lda #0
	sta cqTEXN
cqx_tex:
	ldx cqTEXN
	lda cqSkip,x
	bne cqx_skip
	lda #0
	sta cqCOLN
cqx_col:
	jsr cqx_unpk
	jsr cqx_tail
	inc cqCOLN
	lda cqCOLN
	cmp #16
	jne cqx_col
cqx_skip:
	clc
	lda cqSRC
	adc #128
	sta cqSRC
	bcc cqx_s
	inc cqSRC+1
cqx_s:
	inc cqTEXN
	lda cqTEXN
	cmp #CQ_NTEX
	jne cqx_tex
; the sets: texture 26 + s, column c: the bottom-stored piece 2 s upright from the texture's row 31 up, the top-stored piece 2 s + 1 upside down from row 0 down (a piece's rows from its first row sy up)
	lda #CQ_NTEX
	sta cqTEXN
cqxs_set:
	lda #0
	sta cqCOLN
cqxs_col:
	ldx #31
	lda #0
cqxs_z:
	sta cqPIX,x
	dex
	bpl cqxs_z
	lda cqTEXN
	sec
	sbc #CQ_NTEX
	asl
	sta cqBASE	; the piece: 2 s, then 2 s + 1
cqxs_half:
	ldx cqBASE
	lda cqCOLN
	cmp cqPW,x
	bcs cqxs_nh	; no such column in the piece
	and #$0c
	asl
	asl
	asl	; (col >> 2) * 32
	clc
	adc cqPSY,x
	clc
	adc cqPSL,x
	sta cqSRC2
	lda cqPSH,x
	adc #0
	sta cqSRC2+1
	lda cqCOLN
	and #3
	eor #3
	sta cqSH
	lda cqPHT,x
	sta cqR	; the rows to go
	lda cqBASE
	and #1
	beq cqxs_b
	lda #0	; top-stored: upside down, the first row at the top
	ldx #1
	bne cqxs_g
cqxs_b:
	lda #31	; bottom-stored: upright, the first row at the bottom
	ldx #$ff
cqxs_g:
	sta cqxIDX
	stx cqxDLT
	ldy #0
cqxs_r:
	lda (cqSRC2),y
	ldx cqSH
	beq cqxs_s1
cqxs_s0:
	lsr
	lsr
	dex
	bne cqxs_s0
cqxs_s1:
	and #3
	ldx cqxIDX
	sta cqPIX,x
	txa
	clc
	adc cqxDLT
	sta cqxIDX
	iny
	dec cqR
	bne cqxs_r
cqxs_nh:
	inc cqBASE
	lda cqBASE
	and #1
	bne cqxs_half	; the second half of the set
	jsr cqx_tail
	inc cqCOLN
	lda cqCOLN
	cmp #16
	jne cqxs_col
	inc cqTEXN
	lda cqTEXN
	cmp #CQ_NTEX + CQ_NSET
	jne cqxs_set
; the window face (texture CQ_WINTEX): the texture 1's columns with the rows 8 .. 23 black (pattern 00): the face of a window shows its top and bottom quarters, the middle half is the sill's (and where the far view ends, the face blacks the rest out)
	lda #<(CQ_TEXSRC + 128)
	sta cqSRC
	lda #>(CQ_TEXSRC + 128)
	sta cqSRC+1
	lda #CQ_WINTEX
	sta cqTEXN
	lda #0
	sta cqCOLN
cqxw_col:
	jsr cqx_unpk
	ldx #8
	lda #0
cqxw_z:
	sta cqPIX,x
	inx
	cpx #24
	bne cqxw_z
	jsr cqx_tail
	inc cqCOLN
	lda cqCOLN
	cmp #16
	bne cqxw_col
	jmp cqx_rows
; the table cqRows (256 bytes, bank 1 $0d00) from the boot data cqRowsSrc, in six pieces of the 51 bytes cqx_put copies (the last overlaps the one before)
cqx_rows:
	ldx #$05
cqxr_p:
	lda cqxrOff,x
	sta cqDST
	clc
	adc #<cqRowsSrc
	sta cqSRC
	lda #>cqRowsSrc
	adc #$00
	sta cqSRC+1
	lda #>cqRows
	sta cqDST+1
	ldy #$32
cqxr_c:
	lda (cqSRC),y
	sta cqOUT,y
	dey
	bpl cqxr_c
	jsr cqx_put
	dex
	bpl cqxr_p
	rts
; the 32 pixels of the column cqCOLN of the texture at (cqSRC), into cqPIX (top row first)
cqx_unpk:
; the column's 32 pixels: byte (col>>2)*32 + r, pixel col&3 counted from the high bits
	lda cqCOLN
	and #$0c
	asl
	asl
	asl
	sta cqBASE
	lda cqCOLN
	and #3
	eor #3
	sta cqSH	; number of 2-bit right shifts
	lda cqBASE	; the texture is stored bottom row first (the original's drawColumn draws bottom up): read it from the last row
	clc
	adc #31
	tay
	lda #0
	sta cqR
cqx_unp:
	lda (cqSRC),y
	ldx cqSH
	beq cqx_u1
cqx_u0:
	lsr
	lsr
	dex
	bne cqx_u0
cqx_u1:
	and #3
	ldx cqR
	sta cqPIX,x
	dey
	inc cqR
	lda cqR
	cmp #32
	bne cqx_unp
	rts

; the four views of the column in cqPIX, the 51 bytes, into bank 1 (burst) at the page of texture cqTEXN and the column offset of cqCOLN
cqx_tail:
	ldx #31
cqx_d:
	ldy cqPIX,x
	lda cqPKTU,y
	sta cqTUA,x
	lda cqPKTL,y
	sta cqTLA,x
	lda cqPKBU,y
	sta cqBUA,x
	lda cqPKBL,y
	sta cqBLA,x
	dex
	bpl cqx_d
!gen cqexpandloops
	ldx cqTEXN
	ldy cqCOLN
	lda cqColLo,y
	sta cqDST
	lda cqTexPage,x
	clc
	adc cqColHi,y
	sta cqDST+1
	jmp cqx_put

; the 51 bytes of cqOUT (the common RAM) into bank 1 at (cqDST): the mirrored RAM, because the instructions after the write to $ff00 are fetched from bank 1
!segment CQCODE2
cqx_put:
	lda $ff00
	pha
	lda #CQ_CFG_B1
	sta $ff00
	ldy #50
cqx_cp:
	lda cqOUT,y
	sta (cqDST),y
	dey
	bpl cqx_cp
	pla
	sta $ff00
	rts
!segment CODE

cqxrOff:
	!byte 0, 51, 102, 153, 204, 205
cqRowsSrc:
!gen hrrows
cqSkip:
!gen hrskip
cqPSL:
!gen hrpsl
cqPSH:
!gen hrpsh
cqPSY:
!gen hrpsy
cqPHT:
!gen hrpht
cqPW:
!gen hrpw
cqBlank:
!gen hrblank
cqxIDX:
	!fill 1, 0
cqxDLT:
	!fill 1, 0
!else
_cq_expand:
	lda #<CQ_TEXSRC
	sta cqSRC
	lda #>CQ_TEXSRC
	sta cqSRC+1
	lda #<CQ_COLDST
	sta cqDST
	lda #>CQ_COLDST
	sta cqDST+1
	lda #CQ_NTEX
	sta cqTEXN
cqx_tex:
	lda #0
	sta cqCOLN
cqx_col:
; the column's 32 pixels: byte (col>>2)*32 + r, pixel col&3 counted from the high bits
	lda cqCOLN
	and #$0c
	asl
	asl
	asl
	sta cqBASE
	lda cqCOLN
	and #3
	eor #3
	sta cqSH	; number of 2-bit right shifts
	lda cqBASE	; the texture is stored bottom row first (the original's drawColumn draws bottom up): read it from the last row
	clc
	adc #31
	tay
	lda #0
	sta cqR
cqx_unp:
	lda (cqSRC),y
	ldx cqSH
	beq cqx_u1
cqx_u0:
	lsr
	lsr
	dex
	bne cqx_u0
cqx_u1:
	and #3
	ldx cqR
	sta cqPIX,x
	dey
	inc cqR
	lda cqR
	cmp #32
	bne cqx_unp
; the four views of the column
	ldx #31
cqx_d:
	ldy cqPIX,x
	lda cqPKTU,y
	sta cqTUA,x
	lda cqPKTL,y
	sta cqTLA,x
	lda cqPKBU,y
	sta cqBUA,x
	lda cqPKBL,y
	sta cqBLA,x
	dex
	bpl cqx_d
; the 51 bytes
!gen cqexpandloops
; into bank 1 (burst), then on to the next column


	lda $ff00
	pha
	lda #CQ_CFG_B1
	sta $ff00
	ldy #50
cqx_cp:
	lda cqOUT,y
	sta (cqDST),y
	dey
	bpl cqx_cp
	pla
	sta $ff00

	clc
	lda cqDST
	adc #64	; a column has a 64-byte slot (51 used): a texture is 4 pages, column c at +64 c
	sta cqDST
	bcc cqx_nx
	inc cqDST+1
cqx_nx:
	inc cqCOLN
	lda cqCOLN
	cmp #16
	jne cqx_col
	clc
	lda cqSRC
	adc #128
	sta cqSRC
	bcc cqx_s
	inc cqSRC+1
cqx_s:
	dec cqTEXN
	jne cqx_tex
	rts

!endif

cqPKTU:
!gen cqpktu
cqPKTL:
!gen cqpktl
cqPKBU:
!gen cqpkbu
cqPKBL:
!gen cqpkbl

!endif

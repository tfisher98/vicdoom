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

_cq_expand:
	lda #<CQ_TEXSRC
	sta cqSRC
	lda #>CQ_TEXSRC
	sta cqSRC+1
!ifopt HALFRES=1
	lda #0	; HALFRES: texture t, column c go to hrtexpage[t] + hrcol[c] (a page with room in bank 1)
	sta cqTEXN
!else
	lda #<CQ_COLDST
	sta cqDST
	lda #>CQ_COLDST
	sta cqDST+1
	lda #CQ_NTEX
	sta cqTEXN
!endif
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


!ifopt HALFRES=1
	ldx cqTEXN
	ldy cqCOLN
	lda cqColLo,y
	sta cqDST
	lda cqTexPage,x
	clc
	adc cqColHi,y
	sta cqDST+1
!endif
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

!ifopt HALFRES=1
!else
	clc
	lda cqDST
	adc #64	; a column has a 64-byte slot (51 used): a texture is 4 pages, column c at +64 c
	sta cqDST
	bcc cqx_nx
	inc cqDST+1
cqx_nx:
!endif
	inc cqCOLN
	lda cqCOLN
	cmp #16
	jne cqx_col
!ifopt HALFRES=1
	jsr cqRawCopy	; the transparent objects are drawn from the raw texture: a copy in bank 1, in the page's last 128 bytes
!endif
	clc
	lda cqSRC
	adc #128
	sta cqSRC
	bcc cqx_s
	inc cqSRC+1
cqx_s:
!ifopt HALFRES=1
	inc cqTEXN
	lda cqTEXN
	cmp #CQ_NTEX
	jne cqx_tex
!else
	dec cqTEXN
	jne cqx_tex
!endif
	rts

cqPKTU:
!gen cqpktu
cqPKTL:
!gen cqpktl
cqPKBU:
!gen cqpkbu
cqPKBL:
!gen cqpkbl

!endif

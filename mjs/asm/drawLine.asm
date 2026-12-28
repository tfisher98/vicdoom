; drawLine  (translated from drawLine.s by ca65tr.mjs)
; exports: _automap_draw _drawLine _automap_sawEdge _automap_resetEdges _automap_setEdges automap_drawSector drawPlayer drawLine offsetAndScaleVerts offsetAndScaleVert0 offsetAndScaleVert1
; imports: addysp sp x0 y0 x1 y1 dx dy sx sy ndxp1 err addr chk drewAPixel _getSinOf _getCosOf







drawLine__buffer = $BE00

!segment LOWCODE

minx:
	!word 0
maxx:
	!word 0
miny:
	!word 0
maxy:
	!word 0
player_x:
	!word 0
player_y:
	!word 0
player_a:
	!byte 0
drawLine__sina:
	!word 0
drawLine__cosa:
	!word 0
zoom:
	!byte 0
shift:
	!byte 128, 64, 32, 16, 8, 4, 2, 1
edgesSeen:
	!fill 32, 0

_automap_resetEdges:	; .proc _automap_resetEdges
	ldx #31
	lda #0
drawLine_u1:
	sta edgesSeen,x
	dex
	bpl drawLine_u1
	rts
			; .endproc

_automap_setEdges:	; .proc _automap_setEdges
	ldx #31
	lda #$FF
drawLine_u2:
	sta edgesSeen,x
	dex
	bpl drawLine_u2
	rts
			; .endproc












drawLine:	; .proc drawLine

;   signed char err, e2;
;   char drewAPixel = 0;
;   int maxx = x1;
;   int maxy = y1;
;   int minx = x0;
;   int miny = y0;
;   signed char sx = 1;
;   signed char sy = 1;
;   signed char dx = x1-x0;
;   signed char dy = y1-y0;
;   if (dx < 0)
;   {
;     sx = -1;
;     dx = -dx;
;     maxx = x0;
;     minx = x1;
;   }
;   if (dy < 0)
;   {
;     sy = -1;
;     dy = -dy;
;     maxy = y0;
;     miny = y1;
;   }
;   if (maxx >= 0 && minx < 64 && maxy >= 0 && miny < 64)
;   {

	lda #0
	sta drewAPixel
	sta sx+1
	sta sy+1
	lda x1
	sec
	sbc x0
	sta dx
	bpl drawLine_top_dxpositive
; dxnegative
	eor #$ff
	clc
	adc #1
	sta dx
	lda #-1
	sta sx
	sta sx+1
	lda x0
	sta maxx
	lda x0+1
	sta maxx+1
	lda x1
	sta minx
	lda x1+1
	sta minx+1
	jmp drawLine_top_checkxbbox
drawLine_top_dxpositive:
	lda #1
	sta sx
	lda x1
	sta maxx
	lda x1+1
	sta maxx+1
	lda x0
	sta minx
	lda x0+1
	sta minx+1

drawLine_top_checkxbbox:
	lda maxx+1
	bmi drawLine_top_end1
	lda minx+1
	bmi drawLine_top_checky
	cmp #1
	bpl drawLine_top_end1
!ifopt BIGVIEW=1
	lda minx
	and #$80
	beq drawLine_top_checky
!else
	lda minx
	and #$c0
	beq drawLine_top_checky
!endif
drawLine_top_end1:
	rts

drawLine_top_checky:

	lda y1
	sec
	sbc y0
	sta dy
	bpl drawLine_top_dypositive
; dynegative
	eor #$ff
	clc
	adc #1
	sta dy
	lda #-1
	sta sy
	sta sy+1
	lda y0
	sta maxy
	lda y0+1
	sta maxy+1
	lda y1
	sta miny
	lda y1+1
	sta miny+1
	jmp drawLine_top_checkybbox
drawLine_top_dypositive:
	lda #1
	sta sy
	lda y1
	sta maxy
	lda y1+1
	sta maxy+1
	lda y0
	sta miny
	lda y0+1
	sta miny+1

drawLine_top_checkybbox:
	lda maxy+1
	bmi drawLine_top_end2
	lda miny+1
	bmi drawLine_top_checkspassed
	cmp #1
	bpl drawLine_top_end2
!ifopt BIGVIEW=1
	lda miny
	cmp #BV_H
	bcc drawLine_top_checkspassed
!else
	lda miny
	and #$c0
	beq drawLine_top_checkspassed
!endif
drawLine_top_end2:
	rts

drawLine_top_checkspassed:

	lda dx
	eor #$ff
	clc
	adc #1
	clc
	adc #1
	sta ndxp1

; err = (dx > dy) ? dx>>1 : -(dy>>1);

	lda dx
	cmp dy
	bmi drawLine_top_dygreater
	cmp #$80
	ror
	sta err
	jmp drawLine_loop
drawLine_top_dygreater:
	lda dy
	eor #$ff
	clc
	adc #1
	cmp #$80
	ror
	sta err

drawLine_loop:

; signed char chk = (x0 & 0xc0) | (y0 & 0xc0);
; if (!chk)

!ifopt BIGVIEW=1
	lda x0
	and #$80
	sta chk
	lda y0
	cmp #BV_H
	bcc drawLine_inY
	lda #1
	!byte $2c	; bit: skip the lda #0
drawLine_inY:
	lda #0
	ora chk
	beq drawLine_loop_drawAPixel
!else
	lda x0
	and #$c0
	sta chk
	lda y0
	and #$c0
	ora chk
	beq drawLine_loop_drawAPixel
!endif

	lda drewAPixel
	beq drawLine_loop_checkForEnd
	rts

; int a = buffer + ((x0&0xf8)<<3) + y0;
; POKE(a, PEEK(a) | shift[x0&7]);
; drewAPixel = 1;

drawLine_loop_drawAPixel:
!ifopt BIGVIEW=1
	lda x0
	tax
	lsr
	lsr
	lsr
	and #$0f
	tay
	lda colLo,y
	sta addr
	lda colHi,y
	sta addr+1
!else
	lda x0
	tax
	and #$38
	asl
	asl
	asl
	sta addr
	lda #>drawLine__buffer
	adc #0
	sta addr+1
!endif
	txa
	and #$7
	tax
	ldy y0
	lda (addr),y
	ora shift,x
	sta (addr),y
	lda #1
	sta drewAPixel

drawLine_loop_checkForEnd:

; if (x0 == x1 && y0 == y1) return;

	lda x0
	cmp x1
	bne drawLine_loop_updateXandY
	lda y0
	cmp y1
	bne drawLine_loop_updateXandY
	lda x0+1
	cmp x1+1
	bne drawLine_loop_updateXandY
	lda y0+1
	cmp y1+1
	bne drawLine_loop_updateXandY
	rts

drawLine_loop_updateXandY:

; e2 = err;
; if (e2 > -dx)
; {
;   err -= dy;
;   x0 += sx;
; }
; if (e2 < dy)
; {
;   err += dx;
;   y0 += sy;
; }

	lda err
	tax
	cmp ndxp1
	bmi drawLine_noxinc
	sec
	sbc dy
	sta err
	lda x0
	clc
	adc sx
	sta x0
	lda x0+1
	adc sx+1
	sta x0+1

drawLine_noxinc:

	txa
	cmp dy
	bpl drawLine_loop
	lda err
	clc
	adc dx
	sta err
	lda y0
	clc
	adc sy
	sta y0
	lda y0+1
	adc sy+1
	sta y0+1
	jmp drawLine_loop
			; .endproc

drawLine__numSectors:
	!byte 0
drawLine__sectorIndex:
	!byte 0
drawLine__numVerts:
	!byte 0
drawLine__edgeIndex:
	!byte 0
globalEdgeIndex:
	!byte 0
secondVertexIndex:
	!byte 0
offsetX:
	!word 0
offsetY:
	!word 0

_automap_sawEdge:	; .proc _automap_sawEdge
	tay
	and #7
	tax
	tya
	lsr
	lsr
	lsr
	tay
	lda edgesSeen,y
	ora shift,x
	sta edgesSeen,y
	rts
			; .endproc

offsetAndScaleVert0:	; .proc offsetAndScaleVert0
	ldy #0
	lda x0
	bpl drawLine_u3
	dey
drawLine_u3:
	sty x0+1
	ldy #0
	lda y0
	bpl drawLine_u4
	dey
drawLine_u4:
	sty y0+1
	lda x0
	clc
	adc offsetX
	sta x0
	lda x0+1
	adc offsetX+1
	sta x0+1
	lda offsetY
	sec
	sbc y0
	sta y0
	lda offsetY+1
	sbc y0+1
	sta y0+1

	lda zoom
	cmp #2
	bne drawLine_u5
	asl x0
	rol x0+1
	asl y0
	rol y0+1
drawLine_u5:
	lda x0
	clc
	adc #BV_W
	sta x0
	bcc drawLine_u6
	inc x0+1
drawLine_u6:
	lda y0
	clc
	adc #BV_HH
	sta y0
	bcc drawLine_u7
	inc y0+1
drawLine_u7:

	rts
			; .endproc

offsetAndScaleVert1:	; .proc offsetAndScaleVert1
	ldy #0
	lda x1
	bpl drawLine_u8
	dey
drawLine_u8:
	sty x1+1
	ldy #0
	lda y1
	bpl drawLine_u9
	dey
drawLine_u9:
	sty y1+1
	lda x1
	clc
	adc offsetX
	sta x1
	lda x1+1
	adc offsetX+1
	sta x1+1
	lda offsetY
	sec
	sbc y1
	sta y1
	lda offsetY+1
	sbc y1+1
	sta y1+1

	lda zoom
	cmp #2
	bne drawLine_u10
	asl x1
	rol x1+1
	asl y1
	rol y1+1
drawLine_u10:
	lda x1
	clc
	adc #BV_W
	sta x1
	bcc drawLine_u11
	inc x1+1
drawLine_u11:
	lda y1
	clc
	adc #BV_HH
	sta y1
	bcc drawLine_u12
	inc y1+1
drawLine_u12:

	rts
			; .endproc

offsetAndScaleVerts:	; .proc offsetAndScaleVerts
	jsr offsetAndScaleVert0
	jmp offsetAndScaleVert1
			; .endproc

!ifopt HALFRES=1
automap_drawSector:
; A - the sector: its walls that were seen (edgesSeen) are drawn
	sta drawLine__sectorIndex
	tax
	lda secNumVerts,x
	sta drawLine__numVerts
	lda #0
	sta drawLine__edgeIndex
automap_drawSector_top_loop:
	ldx drawLine__sectorIndex
	jsr secSlots
	ldy drawLine__edgeIndex
	lda (ptr3),y	; a wall (not a portal)
	bpl automap_drawSector_top_next
	lda (ptr2),y	; that was seen
	tay
	and #7
	tax
	tya
	lsr
	lsr
	lsr
	tay
	lda edgesSeen,y
	and shift,x
	beq automap_drawSector_top_next
	ldx drawLine__edgeIndex	; the edge's end: the next vertex
	inx
	cpx drawLine__numVerts
	bne automap_drawSector_top_skip
	ldx #0
automap_drawSector_top_skip:
	stx secondVertexIndex
	ldy drawLine__edgeIndex
	lda (ptr1),y
	tay
	lda vertX,y
	sta x0
	lda vertY,y
	sta y0
	ldy secondVertexIndex
	lda (ptr1),y
	tay
	lda vertX,y
	sta x1
	lda vertY,y
	sta y1
	jsr offsetAndScaleVerts
	jsr drawLine
automap_drawSector_top_next:
	inc drawLine__edgeIndex
	lda drawLine__edgeIndex
	cmp drawLine__numVerts
	jne automap_drawSector_top_loop
	rts
!else
automap_drawSector:	; .proc automap_drawSector
	sta drawLine__sectorIndex
	jsr _getNumVerts
	sta drawLine__numVerts
	lda #0
	sta drawLine__edgeIndex

automap_drawSector_top_loop:
	lda drawLine__edgeIndex
	ldx drawLine__sectorIndex
	jsr getEdgeIndex
	ldx drawLine__sectorIndex
	jsr getOtherSector
	cmp #0
	bmi drawLine_u13
	jmp automap_drawSector_top_next
drawLine_u13:
	lda drawLine__edgeIndex
	ldx drawLine__sectorIndex
	jsr getEdgeIndex
	tay
	and #7
	tax
	tya
	lsr
	lsr
	lsr
	tay
	lda edgesSeen,y
	and shift,x
	bne drawLine_u14
	jmp automap_drawSector_top_next
drawLine_u14:
	ldx drawLine__edgeIndex
	inx
	cpx drawLine__numVerts
	bne automap_drawSector_top_skip
	ldx #0
automap_drawSector_top_skip:
	stx secondVertexIndex

	lda drawLine__edgeIndex
	ldx drawLine__sectorIndex
	jsr getSectorVertexXY
	stx x0
	sty y0

	lda secondVertexIndex
	ldx drawLine__sectorIndex
	jsr getSectorVertexXY
	stx x1
	sty y1

	jsr offsetAndScaleVerts

	jsr drawLine

automap_drawSector_top_next:
	inc drawLine__edgeIndex
	ldx drawLine__edgeIndex
	cpx drawLine__numVerts
	beq drawLine_u15
	jmp automap_drawSector_top_loop
drawLine_u15:
	rts
			; .endproc
!endif

drawPlayer:	; .proc drawPlayer
	lda player_a
	jsr _getSinOf
	ldx #5
drawLine_u16:
	cmp #$80
	ror
	dex
	bne drawLine_u16
	sta drawLine__sina
	ldy #0
	lda drawLine__sina
	bpl drawLine_u17
	dey
drawLine_u17:
	sty drawLine__sina+1

	lda player_a
	jsr _getCosOf
	ldx #5
drawLine_u18:
	cmp #$80
	ror
	dex
	bne drawLine_u18
	sta drawLine__cosa
	ldy #0
	lda drawLine__cosa
	bpl drawLine_u19
	dey
drawLine_u19:
	sty drawLine__cosa+1

	lda player_x
	sta x0
	sta x1
	lda player_y
	sta y0
	sta y1
	jsr offsetAndScaleVerts

	lda x1
	clc
	adc drawLine__sina
	sta x1
	lda x1+1
	adc drawLine__sina+1
	sta x1+1
	lda y1
	sec
	sbc drawLine__cosa
	sta y1
	lda y1+1
	sbc drawLine__cosa+1
	sta y1+1

	lda x0
	sec
	sbc drawLine__sina
	sta x0
	lda x0+1
	sbc drawLine__sina+1
	sta x0+1
	lda y0
	clc
	adc drawLine__cosa
	sta y0
	lda y0+1
	adc drawLine__cosa+1
	sta y0+1

	jsr drawLine

;lda sina
;asr_a
;sta sina
	ldy #0
	lda drawLine__sina
	bpl drawLine_u20
	dey
drawLine_u20:
	sty drawLine__sina+1
;lda cosa
;asr_a
;sta cosa
	ldy #0
	lda drawLine__cosa
	bpl drawLine_u21
	dey
drawLine_u21:
	sty drawLine__cosa+1

	lda player_x
	sta x0
	lda player_y
	sta y0
	jsr offsetAndScaleVert0

	lda x0
	sec
	sbc drawLine__cosa
	sta x0
	lda x0+1
	sbc drawLine__cosa+1
	sta x0+1
	lda y0
	sec
	sbc drawLine__sina
	sta y0
	lda y0+1
	sbc drawLine__sina+1
	sta y0+1

	jsr drawLine

	lda player_x
	sta x0
	lda player_y
	sta y0
	jsr offsetAndScaleVert0

	lda x0
	clc
	adc drawLine__cosa
	sta x0
	lda x0+1
	adc drawLine__cosa+1
	sta x0+1
	lda y0
	clc
	adc drawLine__sina
	sta y0
	lda y0+1
	adc drawLine__sina+1
	sta y0+1

	jsr drawLine

	rts
			; .endproc

_automap_draw:	; .proc _automap_draw
	sta player_a

	ldy #0
	lda _automap_draw_args
	sta player_y
	iny
	lda _automap_draw_args+1
	sta player_x
	iny
	lda _automap_draw_args+2
	sta zoom
	iny
	lda _automap_draw_args+3
	sta offsetY
	iny
	lda _automap_draw_args+4
	sta offsetY+1
	iny
	lda _automap_draw_args+5
	sta offsetX
	iny
	lda _automap_draw_args+6
	sta offsetX+1
	iny

	ldy #0
	lda player_x
	bpl drawLine_u22
	dey
drawLine_u22:
	sty player_x+1
	ldy #0
	lda player_y
	bpl drawLine_u23
	dey
drawLine_u23:
	sty player_y+1

	lda offsetX
	sec
	sbc player_x
	sta offsetX
	lda offsetX+1
	sbc player_x+1
	sta offsetX+1
	lda offsetY
	clc
	adc player_y
	sta offsetY
	lda offsetY+1
	adc player_y+1
	sta offsetY+1

; draw player
; a=0 is pointing right up

	jsr drawPlayer

	jsr _getNumSectors
	sta drawLine__numSectors
	lda #0
	sta drawLine__sectorIndex

_automap_draw_top_loop:
	jsr automap_drawSector
	inc drawLine__sectorIndex
	lda drawLine__sectorIndex
	cmp drawLine__numSectors
	bne _automap_draw_top_loop

_automap_draw_top_end:
	rts
			; .endproc

_drawLine:	; .proc _drawLine
	sta y1
	stx y1+1

	ldy #0
	lda (sp),y
	sta x1
	iny
	lda (sp),y
	sta x1+1

	iny
	lda (sp),y
	sta y0
	iny
	lda (sp),y
	sta y0+1

	iny
	lda (sp),y
	sta x0
	iny
	lda (sp),y
	sta x0+1

	jsr drawLine

	ldy #6
	jmp addysp
			; .endproc




!segment BSS
; _automap_draw: its arguments (the image of the stack frame it used to have; the last argument first). A procedure: not recursive, not run from an interrupt.
_automap_draw_args:
	!fill 7, $00
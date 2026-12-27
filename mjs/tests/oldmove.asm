; the cc65 version of try_move (src/p_enemy.c), as it was in asm/p_enemy.asm: tools/movetest.mjs plays it (PATCH_ASM=mjs/tests/oldmove.asm) as the reference for asm/hrmove.asm
!segment CODE

_try_move:	; .proc _try_move

!segment BSS

_try_move_L0198:
	!fill 1, $00
_try_move_L0199:
	!fill 1, $00
_try_move_L019A:
	!fill 1, $00
_try_move_L019B:
	!fill 1, $00
_try_move_L019C:
	!fill 1, $00
_try_move_L019D:
	!fill 1, $00
_try_move_L019E:
	!fill 1, $00
_try_move_L019F:
	!fill 1, $00
_try_move_L01A0:
	!fill 1, $00
_try_move_L01A1:
	!fill 2, $00
_try_move_L01A2:
	!fill 2, $00
_try_move_L01A3:
	!fill 2, $00
_try_move_L01A4:
	!fill 2, $00
_try_move_L01A5:
	!fill 2, $00
_try_move_L01A6:
	!fill 2, $00
_try_move_L01A7:
	!fill 2, $00
_try_move_L01A8:
	!fill 1, $00
_try_move_L01A9:
	!fill 1, $00
_try_move_L01AA:
	!fill 1, $00
_try_move_L01AB:
	!fill 1, $00
_try_move_L01AE:
	!fill 1, $00
_try_move_L01B0:
	!fill 1, $00
_try_move_L01B3:
	!fill 2, $00
_try_move_L01B6:
	!fill 2, $00

!segment CODE

;; returns sector that would result from moving active object by move trydx,trydy
;; result is -1 if movment would cross an impassable wall
; {
	sta _try_move_args
	stx _try_move_args+1
; char curSector = getObjectSector(objIndex);
	lda _objIndex
	jsr _getObjectSector
	sta _try_move_L01AB
; char sectorToReturn = curSector;
	sta _try_move_L01AE
; char secNumVerts = getNumVerts(curSector);
	lda _try_move_L01AB
	jsr _getNumVerts
	sta _try_move_L01B0
; int tx = getObjectX(objIndex) + trydx;
	lda _objIndex
	jsr _getObjectX
	sta ptr1
	stx ptr1+1
	ldx _try_move_args+3
	lda _try_move_args+2
	clc
	adc ptr1
	sta _try_move_L01B3
	txa
	adc ptr1+1
	sta _try_move_L01B3+1
; int ty = getObjectY(objIndex) + trydy;
	lda _objIndex
	jsr _getObjectY
	sta ptr1
	stx ptr1+1
	ldx _try_move_args+1
	lda _try_move_args
	clc
	adc ptr1
	sta _try_move_L01B6
	txa
	adc ptr1+1
	sta _try_move_L01B6+1
;; see which edge the new coordinate is behind
; for (i = 0; i < secNumVerts; ++i)
	lda #$00
	sta _try_move_L0199
_try_move_L01B9:
	ldx #$00
	lda _try_move_L0199
	cmp _try_move_L01B0
	jcs _try_move_L01BA
; ni = getNextEdge(curSector, i);
	lda _try_move_L01AB
	sta _getNextEdge_args
	lda _try_move_L0199
	jsr _getNextEdge
	sta _try_move_L019A
; vertGlobalIndex = getVertexIndex(curSector, i);
	lda _try_move_L01AB
	sta _getVertexIndex_args
	lda _try_move_L0199
	jsr _getVertexIndex
	sta _try_move_L01A9
; vert2GlobalIndex = getVertexIndex(curSector, ni);
	lda _try_move_L01AB
	sta _getVertexIndex_args
	lda _try_move_L019A
	jsr _getVertexIndex
	sta _try_move_L01AA
; v1x = getVertexX(vertGlobalIndex);
	lda _try_move_L01A9
	jsr _getVertexX
	sta _try_move_L019B
; v1y = getVertexY(vertGlobalIndex);
	lda _try_move_L01A9
	jsr _getVertexY
	sta _try_move_L019C
; v2x = getVertexX(vert2GlobalIndex);
	lda _try_move_L01AA
	jsr _getVertexX
	sta _try_move_L019D
; v2y = getVertexY(vert2GlobalIndex);
	lda _try_move_L01AA
	jsr _getVertexY
	sta _try_move_L019E
; ex = v2x - v1x;
	ldx #$00
	lda _try_move_L019D
	bpl _try_move_L01DB
	dex
_try_move_L01DB:
	sta _tosc
	stx _tosc+1
	ldx #$00
	lda _try_move_L019B
	bpl _try_move_L01DC
	dex
_try_move_L01DC:
	jsr tossubax_c
	sta _try_move_L019F
; ey = v2y - v1y;
	ldx #$00
	lda _try_move_L019E
	bpl _try_move_L01DF
	dex
_try_move_L01DF:
	sta _tosc
	stx _tosc+1
	ldx #$00
	lda _try_move_L019C
	bpl _try_move_L01E0
	dex
_try_move_L01E0:
	jsr tossubax_c
	sta _try_move_L01A0
;; check if moving towards edge
;; dot = trydx*ey - trydy*ex;
;; TODO : this could be faster with an angle comparison
; fastMultiplySetup16x8(ey);
	jsr _fastMultiplySetup16x8
; dot = fastMultiply16x8(trydx);
	ldx _try_move_args+3
	lda _try_move_args+2
	jsr _fastMultiply16x8
	sta _try_move_L01A3
	stx _try_move_L01A3+1
; fastMultiplySetup16x8(ex);
	lda _try_move_L019F
	jsr _fastMultiplySetup16x8
; dot -= fastMultiply16x8(trydy);
	ldx _try_move_args+1
	lda _try_move_args
	jsr _fastMultiply16x8
	eor #$FF
	sec
	adc _try_move_L01A3
	sta _try_move_L01A3
	txa
	eor #$FF
	adc _try_move_L01A3+1
	sta _try_move_L01A3+1
; if (dot <= 0)
	lda _try_move_L01A3
	cmp #$01
	lda _try_move_L01A3+1
	sbc #$00
	bvc _try_move_L01ED
	eor #$80
_try_move_L01ED:
	jpl _try_move_L01BB
; px = tx - (((short)v1x)<<8);
	lda _try_move_L01B3
	ldx _try_move_L01B3+1
	sta _tosc
	stx _tosc+1
	lda _try_move_L019B
	cmp #$80
	tax
	lda #$00
	jsr tossubax_c
	sta _try_move_L01A1
	stx _try_move_L01A1+1
; py = ty - (((short)v1y)<<8);
	lda _try_move_L01B6
	ldx _try_move_L01B6+1
	sta _tosc
	stx _tosc+1
	lda _try_move_L019C
	cmp #$80
	tax
	lda #$00
	jsr tossubax_c
	sta _try_move_L01A2
	stx _try_move_L01A2+1
; edgeGlobalIndex = getEdgeIndex(curSector, i);
	lda _try_move_L01AB
	sta _getEdgeIndex_args
	lda _try_move_L0199
	jsr _getEdgeIndex
	sta _try_move_L01A8
; edgeLen = getEdgeLen(edgeGlobalIndex);
	jsr _getEdgeLen
	ldx #$00
	sta _try_move_L01A5
	stx _try_move_L01A5+1
;; height = px * ey - py * ex;
; fastMultiplySetup16x8(ey);
	lda _try_move_L01A0
	jsr _fastMultiplySetup16x8
; height = fastMultiply16x8(px);
	lda _try_move_L01A1
	ldx _try_move_L01A1+1
	jsr _fastMultiply16x8
	sta _try_move_L01A4
	stx _try_move_L01A4+1
; fastMultiplySetup16x8(ex);
	lda _try_move_L019F
	jsr _fastMultiplySetup16x8
; height -= fastMultiply16x8(py);
	lda _try_move_L01A2
	ldx _try_move_L01A2+1
	jsr _fastMultiply16x8
	eor #$FF
	sec
	adc _try_move_L01A4
	sta _try_move_L01A4
	txa
	eor #$FF
	adc _try_move_L01A4+1
	sta _try_move_L01A4+1
; if (height < edgeLen)
	lda _try_move_L01A4
	cmp _try_move_L01A5
	lda _try_move_L01A4+1
	sbc _try_move_L01A5+1
	bvc _try_move_L03C5
	eor #$80
_try_move_L03C5:
	jpl _try_move_L01BB
; fastMultiplySetup8x8(edgeLen);
	lda _try_move_L01A5
	jsr _fastMultiplySetup8x8
; edgeLen2 = fastMultiply8x8(edgeLen);
	lda _try_move_L01A5
	jsr _fastMultiply8x8
	sta _try_move_L01A6
	stx _try_move_L01A6+1
;; distance = px * ex + py * ey;
; fastMultiplySetup16x8(ex);
	lda _try_move_L019F
	jsr _fastMultiplySetup16x8
; distance = fastMultiply16x8(px);
	lda _try_move_L01A1
	ldx _try_move_L01A1+1
	jsr _fastMultiply16x8
	sta _try_move_L01A7
	stx _try_move_L01A7+1
; fastMultiplySetup16x8(ey);
	lda _try_move_L01A0
	jsr _fastMultiplySetup16x8
; distance += fastMultiply16x8(py);
	lda _try_move_L01A2
	ldx _try_move_L01A2+1
	jsr _fastMultiply16x8
	clc
	adc _try_move_L01A7
	sta _try_move_L01A7
	txa
	adc _try_move_L01A7+1
	sta _try_move_L01A7+1
;; check we're within the extents of the edge
; thatSector = getOtherSector(edgeGlobalIndex, curSector);
	lda _try_move_L01A8
	sta _getOtherSector_args
	lda _try_move_L01AB
	jsr _getOtherSector
	sta _try_move_L0198
; if (thatSector != 0xff && !isDoorClosed(edgeGlobalIndex)) {
	cmp #$FF
	beq _try_move_L0225
	lda _try_move_L01A8
	jsr _isDoorClosed
	tax
	bne _try_move_L0225
; if (distance > edgeLen && distance < edgeLen2 - edgeLen) {
	lda _try_move_L01A7
	ldx _try_move_L01A7+1
	sta _tosc
	stx _tosc+1
	lda _try_move_L01A5
	ldx _try_move_L01A5+1
	jsr tosicmp_c
	bmi _try_move_L0225
	beq _try_move_L0225
	lda _try_move_L01A7
	ldx _try_move_L01A7+1
	sta _tosc
	stx _tosc+1
	lda _try_move_L01A6
	sec
	sbc _try_move_L01A5
	pha
	lda _try_move_L01A6+1
	sbc _try_move_L01A5+1
	tax
	pla
	jsr tosicmp_c
	bpl _try_move_L0225
; if (height <= 0) {
	lda _try_move_L01A4
	cmp #$01
	lda _try_move_L01A4+1
	sbc #$00
	bvc _try_move_L022B
	eor #$80
_try_move_L022B:
	bpl _try_move_L0229
; return thatSector;
	ldx #$00
	lda _try_move_L0198
	rts
; return curSector;
_try_move_L0229:
	ldx #$00
	lda _try_move_L01AB
	rts
; if (distance > -edgeLen && distance < edgeLen2 + edgeLen)
_try_move_L0225:
	lda _try_move_L01A7
	ldx _try_move_L01A7+1
	sta _tosc
	stx _tosc+1
	lda _try_move_L01A5
	ldx _try_move_L01A5+1
	jsr negax
	jsr tosicmp_c
	bmi _try_move_L01BB
	beq _try_move_L01BB
	lda _try_move_L01A7
	ldx _try_move_L01A7+1
	sta _tosc
	stx _tosc+1
	lda _try_move_L01A6
	clc
	adc _try_move_L01A5
	pha
	lda _try_move_L01A6+1
	adc _try_move_L01A5+1
	tax
	pla
	jsr tosicmp_c
	bpl _try_move_L01BB
; sectorToReturn = -1;
	lda #$FF
	sta _try_move_L01AE
; for (i = 0; i < secNumVerts; ++i)
_try_move_L01BB:
	inc _try_move_L0199
	jmp _try_move_L01B9
; return sectorToReturn;
_try_move_L01BA:
	lda _try_move_L01AE
; }
	rts

			; .endproc

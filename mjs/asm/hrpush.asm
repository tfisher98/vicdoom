; hrpush -- HALFRES=1: the player's wall collision (push_out), rewritten from the maths up. The old one (src/vicdoom.c, the cc65 output in vicdoom.asm) took each edge's length with a 24-bit square root,
; did its 32-bit products in the C runtime and divided (24 / 16 bits, twice) for every push, and went round all of that again after each push: 20,000..30,000 cycles a frame near a wall.
;
; The constraint is the same: the player is a disc of radius 2 map units (512 raw; 256 raw = one unit) that must stay outside every solid edge: the faces (a wall's line, between its ends) push along the
; wall's normal, the ends (a vertex, when the player is beyond the wall's end) push radially. What changed is how it is computed:
;   * a cheap reject first: the player's unit position against each edge's box, as Cohen-Sutherland outcodes of the sector's vertices (an edge is out when both its vertices are out on the same side):
;     one byte per vertex, no multiplies, nothing precomputed;
;   * the exact cross product H = px*ey - py*ex (24 bits: px, py the player's position from the edge's start, ex, ey the edge's vector, all exact integers) is the signed distance times the edge's length:
;     the test "is the player within 2 units of the wall's line" is H < 512 * len with a length that is never computed: an over-estimate (max + 7/16 min + 3) rejects almost every edge on its own;
;   * for an edge that is close, the length is taken from the logs (the renderer's log2/exp2 tables, 8.8 fixed point, 0.3% accurate): len = hypot from the logs of |ex|, |ey| and a 192-byte table of
;     log2(1 + r^2)/2; the distance is exp2(log2|H| - log2 len); the normal's components are exp2(log2|ey| - log2 len) (s.7); the push is (target - distance) * normal: two 16 x 8 multiplies.
;     No square root, no division. The error of the unit normal (0.4%) is in the direction of the push, a few raw units at most (the distance itself comes from the exact H);
;   * the along-edge test (the player between the edge's ends) is a compare of logs: dist < len^2 * 256 is log2(dist >> 8) < 2 log2 len;
;   * no wall is solved once and left: the walls are relaxed round-robin until every one has been seen satisfied since the last push (a push is exact, so the pusher counts), at most 20 looks; if that
;     fails (a corner the player does not fit in) the player goes back to where he was before this frame's move. The player is never left inside a wall;
;   * the sector is changed when the player's point has crossed an open portal's line (between its ends); the portal's special is done then.
; Not kept from the old code: the open portals' ends are not pushed from (every portal end of the 8 levels is also the end of a solid wall, which pushes), the debug counters on the screen, and that a wall
; was solved once only.
!ifopt HALFRES=1

PP_RIN = 512	; the radius at which a wall is touched (raw units)
PP_VIN = 384	; the radius of a wall's end (a pillar): smaller than a face's, because of the doorway of level 1: 3.61 units (924 raw) between a wall's end and the face of another wall that meets the doorway at a right angle; 516 + 388 fits
PP_VOUT = 388
PP_ROUT = 516	; and the distance the player is put at: a little further, so that the next frame's compare of an unmoved player does not touch again

!segment BSS
ppN:
	!fill 1, 0	; the sectors to look at (the player's, and those his open portals lead to that the player's box overlaps): ppSec, a queue
ppQ:
	!fill 1, 0
ppCur:
	!fill 1, 0
ppNv:
	!fill 1, 0	; the current sector's number of edges
ppI:
	!fill 1, 0	; the current edge (local index) and the one after it
ppJ:
	!fill 1, 0
ppOth:
	!fill 1, 0
ppEd:
	!fill 1, 0
ppSec:
	!fill 8, 0
ppNW:
	!fill 1, 0	; the walls near the player: the edge's start (units), vector, and its length's over-estimate
ppNC:
	!fill 1, 0	; the open portals near him: the same, with the edge's global index and the sector across
pwX1:
	!fill 12, 0
pwY1:
	!fill 12, 0
pwEx:
	!fill 12, 0
pwEy:
	!fill 12, 0
pwLH:
	!fill 12, 0
pwJ:
	!fill 12, 0	; bit 0: the wall's start is the end of an open portal (a jamb), bit 1: its end is the start of one
pcX1:
	!fill 8, 0
pcY1:
	!fill 8, 0
pcEx:
	!fill 8, 0
pcEy:
	!fill 8, 0
pcEd:
	!fill 8, 0
pcOt:
	!fill 8, 0
pvx:
	!fill 8, 0	; the current sector's vertices (units) and their outcodes against the player's box
pvy:
	!fill 8, 0
poc:
	!fill 8, 0
ppLoX:
	!fill 1, 0	; the box: biased (x + 128) unit coordinates, a vertex is left of / below it when v < Lo, right of / above it when v >= Hi
ppHiX:
	!fill 1, 0
ppLoY:
	!fill 1, 0
ppHiY:
	!fill 1, 0
ppK:
	!fill 1, 0
ppRun:
	!fill 1, 0
ppEvals:
	!fill 1, 0
ev1x:
	!fill 1, 0	; the edge being looked at
ev1y:
	!fill 1, 0
evex:
	!fill 1, 0
evey:
	!fill 1, 0
evLH:
	!fill 1, 0
evMode:
	!fill 1, 0	; 0: a wall, 1: an open portal
evJ:
	!fill 1, 0
evJv:
	!fill 1, 0
evpx:
	!fill 2, 0	; the player from the edge's start (raw)
evpy:
	!fill 2, 0
evH:
	!fill 3, 0	; px*ey - py*ex
evD:
	!fill 3, 0	; px*ex + py*ey
evM:
	!fill 3, 0
evLx:
	!fill 2, 0	; log2 of |ex|, |ey| (8.8, relative to 8: log2's convention), then of the length
evLy:
	!fill 2, 0
evLn:
	!fill 2, 0
evS:
	!fill 2, 0	; the push's size
evQx:
	!fill 1, 0	; the push's direction, s.7
evQy:
	!fill 1, 0
evNeg:
	!fill 1, 0
evVx:
	!fill 2, 0	; a vertex push: the player from the vertex
evVy:
	!fill 2, 0

!segment RODATA
hyptab:
	!gen hyplog

!segment CODE

_push_out:
	lda #0
	sta ppNW
	sta ppNC
	sta ppQ
	lda #1
	sta ppN
	lda _playerSector
	sta ppSec
	lda _playerx+1	; the player's unit square (floor), as a box 2 units each way: a vertex v is out on the left when v <= h-3, on the right when v >= h+4
	eor #$80
	sec
	sbc #2
	sta ppLoX
	clc
	adc #6
	sta ppHiX
	lda _playery+1
	eor #$80
	sec
	sbc #2
	sta ppLoY
	clc
	adc #6
	sta ppHiY
ppQloop:
	ldx ppQ
	cpx ppN
	bcs ppResolve
	lda ppSec,x
	inc ppQ
	jsr ppScan
	jmp ppQloop

; ---- resolve the walls
ppResolve:
	lda ppNW
	jeq ppCross
	lda #0
	sta ppK
	sta ppRun
	sta ppEvals
	sta evMode
ppRl:
	ldx ppK
	jsr ppEval
	bcc ppNoPush
	lda #1
	sta ppRun
	bne ppAdv
ppNoPush:
	inc ppRun
ppAdv:
	inc ppEvals
	lda ppEvals
	cmp #20
	bcs ppFail
	lda ppRun
	cmp ppNW
	bcs ppCross
	inc ppK
	lda ppK
	cmp ppNW
	bcc ppRl
	lda #0
	sta ppK
	beq ppRl
ppFail:	; no way out within the looks (two walls too close for the radii: a doorway of 3.61 units between a wall's end of radius 448 and a face of radius 516): the last position stays, at most a few raw units inside one of them

; ---- the portals: has the player's point crossed one?
ppCross:
	lda #1
	sta evMode
	lda #0
	sta ppK
ppCl:
	ldx ppK
	cpx ppNC
	bcs ppDone
	jsr ppEval
	bcc ppCnext
	ldx ppK
	lda pcOt,x
	sta _playerSector
	lda pcEd,x
	jsr _doEdgeSpecial
ppCnext:
	inc ppK
	jmp ppCl
ppDone:
	rts

; ---- ppScan: A = a sector. Its vertices' outcodes, then each edge that is not out: a wall (a solid edge or a closed door) is kept, an open portal puts the sector across it in the queue
ppScan:
	sta ppCur
	tax
	lda secNumVerts,x
	sta ppNv
	lda secBaseLo,x	; the sector's slots: slotVert + base, +264 is slotEdge, +528 slotOther
	clc
	adc #<slotVert
	sta ptr1
	lda secBaseHi,x
	adc #>slotVert
	sta ptr1+1
	lda ptr1
	clc
	adc #<264
	sta ptr2
	lda ptr1+1
	adc #>264
	sta ptr2+1
	lda ptr2
	clc
	adc #<264
	sta ptr3
	lda ptr2+1
	adc #>264
	sta ptr3+1
	ldy #0
ppV:
	lda (ptr1),y
	tax
	lda vertY,x
	sta pvy,y
	eor #$80
	sta tmp2
	lda vertX,x
	sta pvx,y
	eor #$80
	ldx #0
	cmp ppLoX
	bcc ppVxl
	cmp ppHiX
	bcc ppVx0
	ldx #2
	bne ppVx0
ppVxl:
	ldx #1
ppVx0:
	stx tmp1
	lda tmp2
	ldx #0
	cmp ppLoY
	bcc ppVyl
	cmp ppHiY
	bcc ppVy0
	ldx #8
	bne ppVy0
ppVyl:
	ldx #4
ppVy0:
	txa
	ora tmp1
	sta poc,y
	iny
	cpy ppNv
	bne ppV
	ldy #0
ppE:
	sty ppI
	ldx ppI
	inx
	cpx ppNv
	bcc ppEj
	ldx #0
ppEj:
	stx ppJ
	lda poc,y
	and poc,x
	jne ppEnext
	lda (ptr3),y	; the sector across ($ff: none)
	sta ppOth
	lda (ptr2),y	; the edge's global index
	sta ppEd
	lda ppOth
	cmp #$ff
	beq ppWall
	ldx ppEd
	lda doorStatus,x
	and #$0f
	bne ppWall	; a closed door
	ldx #0	; an open portal: is the sector across already in the queue?
ppFind:
	lda ppSec,x
	cmp ppOth
	jeq ppEnext
	inx
	cpx ppN
	bcc ppFind
	cpx #8
	jcs ppEnext
	lda ppOth
	sta ppSec,x
	inc ppN
	ldx ppNC
	cpx #8
	jcs ppEnext
	jsr ppGeom
	ldx ppNC
	lda ev1x
	sta pcX1,x
	lda ev1y
	sta pcY1,x
	lda evex
	sta pcEx,x
	lda evey
	sta pcEy,x
	lda ppEd
	sta pcEd,x
	lda ppOth
	sta pcOt,x
	inc ppNC
	jmp ppEnext
ppWall:
	ldx ppNW
	cpx #12
	jcs ppEnext
	jsr ppGeom
	ldx ppNW
	lda ev1x
	sta pwX1,x
	lda ev1y
	sta pwY1,x
	lda evex
	sta pwEx,x
	lda evey
	sta pwEy,x
	; the length's over-estimate: max + min*7/16 + 3 (len <= max + 0.4142 min)
	lda evex
	bpl ppAx
	eor #$ff
	clc
	adc #1
ppAx:
	sta tmp1
	lda evey
	bpl ppAy
	eor #$ff
	clc
	adc #1
ppAy:
	sta tmp2
	cmp tmp1
	bcc ppMx	; |ey| < |ex|: max = tmp1, min = tmp2
	ldx tmp1	; swap
	sta tmp1
	stx tmp2
ppMx:
	lda tmp2	; min
	lsr
	lsr
	sta tmp3
	lda tmp2
	lsr
	lsr
	lsr
	clc
	adc tmp3
	sta tmp3
	lda tmp2
	lsr
	lsr
	lsr
	lsr
	clc
	adc tmp3
	adc tmp1
	adc #3
	ldx ppNW
	sta pwLH,x
	ldy ppI	; the jambs: the edge before this one and the edge after it, open portals?
	dey
	bpl ppJp
	ldy ppNv
	dey
ppJp:
	jsr ppOpen
	lda #0
	rol
	sta tmp1
	ldy ppJ
	jsr ppOpen
	bcc ppJn
	lda tmp1
	ora #2
	sta tmp1
ppJn:
	ldx ppNW
	lda tmp1
	sta pwJ,x
	inc ppNW
ppEnext:
	ldy ppI
	iny
	cpy ppNv
	jne ppE
	rts

; Y = a local edge of the sector (ptr2, ptr3): C set when it is an open portal (not a wall, not a closed door)
ppOpen:
	lda (ptr3),y
	cmp #$ff
	beq ppOn
	lda (ptr2),y
	tax
	lda doorStatus,x
	and #$0f
	bne ppOn
	sec
	rts
ppOn:
	clc
	rts

; the current edge's start and vector from the vertex cache
ppGeom:
	ldy ppI
	ldx ppJ
	lda pvx,y
	sta ev1x
	lda pvx,x
	sec
	sbc ev1x
	sta evex
	lda pvy,y
	sta ev1y
	lda pvy,x
	sec
	sbc ev1y
	sta evey
	rts

; ---- ppEval: X = the wall (evMode 0) or portal (1) number. Wall: C set if the player was pushed. Portal: C set if his point is across it (between its ends).
ppEval:
	lda evMode
	bne ppLoadC
	lda pwX1,x
	sta ev1x
	lda pwY1,x
	sta ev1y
	lda pwEx,x
	sta evex
	lda pwEy,x
	sta evey
	lda pwLH,x
	sta evLH
	lda pwJ,x
	sta evJ
	jmp ppEv1
ppLoadC:
	lda pcX1,x
	sta ev1x
	lda pcY1,x
	sta ev1y
	lda pcEx,x
	sta evex
	lda pcEy,x
	sta evey
ppEv1:
	lda _playerx	; the player from the edge's start: the low byte is his, the high byte his minus the start's (units)
	sta evpx
	lda _playerx+1
	sec
	sbc ev1x
	sta evpx+1
	lda _playery
	sta evpy
	lda _playery+1
	sec
	sbc ev1y
	sta evpy+1
	lda evey	; H = px*ey - py*ex
	jsr _fastMultiplySetup16x8e24
	lda evpx
	ldx evpx+1
	jsr _fastMultiply16x8e24
	sta evH
	stx evH+1
	lda sreg
	sta evH+2
	lda evex
	jsr _fastMultiplySetup16x8e24
	lda evpy
	ldx evpy+1
	jsr _fastMultiply16x8e24
	sta evM
	stx evM+1
	lda sreg
	sta evM+2
	lda evH
	sec
	sbc evM
	sta evH
	lda evH+1
	sbc evM+1
	sta evH+1
	lda evH+2
	sbc evM+2
	sta evH+2
	lda evMode
	bne ppEvC
	; a wall: out of reach if H >= 512 * (the length's over-estimate): H >> 8 >= 2 * evLH
	lda evLH
	asl
	sta tmp1
	lda #0
	rol
	sta tmp2
	lda evH+1
	cmp tmp1
	lda evH+2
	sbc tmp2
	bvc ppEvR
	eor #$80
ppEvR:
	bmi ppEv2
	clc
	rts
ppEvC:
	lda evH+2	; a portal: only a player behind its line can have crossed it
	bmi ppEv2
	clc
	rts
ppEv2:
	; the logs of |ex|, |ey| and the length
	lda evex
	bpl ppBx
	eor #$ff
	clc
	adc #1
ppBx:
	jsr ppLog8
	sta evLx
	stx evLx+1
	lda evey
	bpl ppBy
	eor #$ff
	clc
	adc #1
ppBy:
	jsr ppLog8
	sta evLy
	stx evLy+1
	jsr ppHyp
	lda evMode
	bne ppEv3
	jsr ppDist	; a wall: its distance from the line first (|H| / len): beyond 512 there is nothing to push, whatever the ends
	lda evS+1
	cmp #>PP_RIN
	jcs ppNoTouch
ppEv3:
	; D = px*ex + py*ey: along the edge, times its length (the multiplier ex is still set up for px)
	lda evpx
	ldx evpx+1
	jsr _fastMultiply16x8e24
	sta evD
	stx evD+1
	lda sreg
	sta evD+2
	lda evey
	jsr _fastMultiplySetup16x8e24
	lda evpy
	ldx evpy+1
	jsr _fastMultiply16x8e24
	clc
	adc evD
	sta evD
	txa
	adc evD+1
	sta evD+1
	lda sreg
	adc evD+2
	sta evD+2
	lda evD+2	; before the edge's start: its first vertex
	jmi ppVert1
	ora evD+1
	jeq ppFace	; D < 256: inside
	lda evD+1	; D >> 8 < len^2 <=> log2(D >> 8) < 2 log2 len (log2's convention: L(D>>8) < 2 L(len) + 2048)
	ldx evD+2
	jsr log2
	sta tmp1
	stx tmp2
	lda evLn
	asl
	sta tmp3
	lda evLn+1
	rol
	sta tmp4
	lda tmp3
	clc
	adc #<2048
	sta tmp3
	lda tmp4
	adc #>2048
	sta tmp4
	lda tmp1
	cmp tmp3
	lda tmp2
	sbc tmp4
	bvc ppEvX
	eor #$80
ppEvX:
	bmi ppFace
	jmp ppVert2


; the point is beside the edge: a portal counts as crossed (H < 0 was tested), a wall is pushed from
ppFace:
	lda evMode
	beq ppFaceW
	sec
	rts
ppFaceW:
	lda evNeg
	bmi ppBehind
	; in front: touching when d < 512
	lda #<PP_ROUT	; s = 516 - d
	sec
	sbc evS
	sta evS
	lda #>PP_ROUT
	sbc evS+1
	sta evS+1
	jmp ppNormal
ppBehind:
	; behind the line, between its ends: pushed back only when the player was in front of it before this frame's move
	jsr ppOldFront
	jcc ppNoTouch
	lda evS	; s = 516 + d, at most 1023
	clc
	adc #<PP_ROUT
	sta evS
	lda evS+1
	adc #>PP_ROUT
	sta evS+1
	cmp #4
	bcc ppNormal
	lda #$ff
	sta evS
	lda #3
	sta evS+1
ppNormal:
	; the unit normal (ey, -ex) / len in s.7: exp2(L(|e.|) - L(len)) / 2, at most 127
	lda evLy
	sta tmp1
	lda evLy+1
	sta tmp2
	jsr ppUnit
	sta evQx
	lda evey
	bpl ppQxp
	lda #0
	sec
	sbc evQx
	sta evQx
ppQxp:
	lda evLx
	sta tmp1
	lda evLx+1
	sta tmp2
	jsr ppUnit
	sta evQy
	lda evex	; -ex: the sign flips
	bmi ppQyp
	lda #0
	sec
	sbc evQy
	sta evQy
ppQyp:
	jmp ppApply
ppNoTouch:
	clc
	rts

; ---- ppDist: evS = |H| / len (unsigned, raw), evNeg = the sign of H: the distance from the line, from the exact H and the length's log
ppDist:
	lda evH+2	; |H| (24 bits, in evM), its sign in evNeg
	sta evNeg
	bpl ppHp
	lda #0
	sec
	sbc evH
	sta evM
	lda #0
	sbc evH+1
	sta evM+1
	lda #0
	sbc evH+2
	sta evM+2
	jmp ppHq
ppHp:
	lda evH
	sta evM
	lda evH+1
	sta evM+1
	lda evH+2
	sta evM+2
ppHq:
	; d = |H| / len = exp2(L(|H| top 16 bits) - L(len)) (minus 8 octaves when the top 16 bits are the low two bytes)
	lda evM+2
	beq ppHlow
	lda evM+1
	ldx evM+2
	jsr log2
	jmp ppHd
ppHlow:
	lda evM+1
	ora evM
	bne ppHl2
	lda #0	; H = 0: the distance is 0
	tax
	jmp ppHz
ppHl2:
	lda evM
	ldx evM+1
	jsr ppLog16
	sta tmp1
	lda tmp1	; (A, X) = L(H) of the low 16 bits; minus 8 octaves
	pha
	txa
	sec
	sbc #8
	tax
	pla
ppHd:
	sec
	sbc evLn
	pha
	txa
	sbc evLn+1
	tax
	pla
	jsr exp2
ppHz:
	sta evS	; d (unsigned, raw)
	stx evS+1
	rts

; ---- ppUnit: tmp2:tmp1 = L(|component|), (the length is in evLn): A = 127 * |component| / len (0..127); 0 for a component of 0 ($8000)
ppUnit:
	lda tmp2
	cmp #$80
	beq ppUz
	lda tmp1
	sec
	sbc evLn
	pha
	lda tmp2
	sbc evLn+1
	tax
	pla
	jsr exp2
	cpx #0	; 256 * c / len: 0..256, halved to 0..128, 128 -> 127
	bne ppU1
	lsr
	rts
ppU1:
	lda #127
	rts
ppUz:
	lda #0
	rts

; ---- ppApply: the push of size evS (positive 16 bits) along (evQx, evQy)/128: the player moves by evS * q >> 7
ppApply:
	lda evQx
	jsr _fastMultiplySetup16x8e24
	lda evS
	ldx evS+1
	jsr _fastMultiply16x8e24
	ldy #0
	jsr ppAdd7
	lda evQy
	jsr _fastMultiplySetup16x8e24
	lda evS
	ldx evS+1
	jsr _fastMultiply16x8e24
	ldy #2
	jsr ppAdd7
	sec
	rts

; the 24-bit product (A, X, sreg) >> 7 added to the player's coordinate at zero page _playerx + Y
ppAdd7:
	asl	; bit 7 of the low byte into the carry
	txa
	rol
	sta tmp1
	lda sreg
	rol
	sta tmp2
	lda _playerx,y
	clc
	adc tmp1
	sta _playerx,y
	lda _playerx+1,y
	adc tmp2
	sta _playerx+1,y
	rts

; ---- the player's old position in front of the edge? C set if so (H >= 0)
ppOldFront:
	lda _playeroldx
	sta evVx
	lda _playeroldx+1
	sec
	sbc ev1x
	sta evVx+1
	lda _playeroldy
	sta evVy
	lda _playeroldy+1
	sec
	sbc ev1y
	sta evVy+1
	lda evey
	jsr _fastMultiplySetup16x8e24
	lda evVx
	ldx evVx+1
	jsr _fastMultiply16x8e24
	sta evM
	stx evM+1
	lda sreg
	sta evM+2
	lda evex
	jsr _fastMultiplySetup16x8e24
	lda evVy
	ldx evVy+1
	jsr _fastMultiply16x8e24
	sta tmp1
	stx tmp2
	lda evM
	sec
	sbc tmp1
	lda evM+1
	sbc tmp2
	lda evM+2
	sbc sreg
	bpl ppOf
	clc
	rts
ppOf:
	sec
	rts

; ---- the ends: the player from the near vertex (the start when D < 0, the end otherwise), pushed radially when within 512
ppVert2:
	lda evJ	; is this end a jamb (next to an open portal)?
	and #2
	sta evJv
	lda evpx	; the end: p - e * 256
	sta evVx
	lda evpx+1
	sec
	sbc evex
	sta evVx+1
	lda evpy
	sta evVy
	lda evpy+1
	sec
	sbc evey
	sta evVy+1
	jmp ppVertGo
ppVert1:
	lda evMode
	beq ppV1w
	clc	; a portal's ends are not pushed from
	rts
ppV1w:
	lda evJ
	and #1
	sta evJv
	lda evpx
	sta evVx
	lda evpx+1
	sta evVx+1
	lda evpy
	sta evVy
	lda evpy+1
	sta evVy+1
ppVertGo:
	lda evMode
	beq ppVg
	clc
	rts
ppVg:
	; |vx|, |vy| (16 bits): outside 512 in either -> no touch
	lda evVx+1
	bpl ppVpx
	lda #0
	sec
	sbc evVx
	sta evM
	lda #0
	sbc evVx+1
	sta evM+1
	jmp ppVcx
ppVpx:
	lda evVx
	sta evM
	lda evVx+1
	sta evM+1
ppVcx:
	lda evVy+1
	bpl ppVpy
	lda #0
	sec
	sbc evVy
	sta evM+2
	lda #0
	sbc evVy+1
	sta tmp4
	jmp ppVcy
ppVpy:
	lda evVy
	sta evM+2
	lda evVy+1
	sta tmp4
ppVcy:
	lda evM+1
	cmp #2
	jcs ppNoTouch
	lda tmp4
	cmp #2
	jcs ppNoTouch
	lda evM	; the logs of the two magnitudes, then the radius
	ldx evM+1
	jsr ppLog16
	sta evLx
	stx evLx+1
	lda evM+2
	ldx tmp4
	jsr ppLog16
	sta evLy
	stx evLy+1
	jsr ppHyp
	lda evLn+1	; touching if r < 512 (L(r) < 256 in log2's convention: 256 * (log2 r - 8)); a jamb: r < 384 (L < 150)
	bmi ppVt
	jne ppNoTouch
	lda evJv
	beq ppVt
	lda evLn
	cmp #150
	jcs ppNoTouch
ppVt:
	lda evJv	; the radius 516 everywhere but at a jamb: the push from a corner's vertex puts the player on one ray, so that he comes to rest at one place in a corner
	jeq ppVok
	; a long step can land just past a wall's end, and the radial push would then put the player on the far side of it: when the old position and the new one are on opposite sides of the vertex
	; (v_old . v_new < 0, v_old >> 3 is a signed byte) the player stays where he was
	lda _playeroldx
	sec
	sbc _playerx
	sta evM
	lda _playeroldx+1
	sbc _playerx+1
	sta evM+1
	lda evM
	clc
	adc evVx
	sta evM
	lda evM+1
	adc evVx+1
	sta evM+1
	jsr ppSh3
	lda evM
	jsr _fastMultiplySetup16x8e24
	lda evVx
	ldx evVx+1
	jsr _fastMultiply16x8e24
	sta evD
	stx evD+1
	lda sreg
	sta evD+2
	lda _playeroldy
	sec
	sbc _playery
	sta evM
	lda _playeroldy+1
	sbc _playery+1
	sta evM+1
	lda evM
	clc
	adc evVy
	sta evM
	lda evM+1
	adc evVy+1
	sta evM+1
	jsr ppSh3
	lda evM
	jsr _fastMultiplySetup16x8e24
	lda evVy
	ldx evVy+1
	jsr _fastMultiply16x8e24
	clc
	adc evD
	sta evD
	txa
	adc evD+1
	sta evD+1
	lda sreg
	adc evD+2
	jpl ppVok
	lda _playeroldx
	sta _playerx
	lda _playeroldx+1
	sta _playerx+1
	lda _playeroldy
	sta _playery
	lda _playeroldy+1
	sta _playery+1
	sec
	rts
ppVok:
	lda evLn
	ldx evLn+1
	jsr exp2
	sta evS	; r
	stx evS+1
	lda #<PP_ROUT
	ldx #>PP_ROUT
	ldy evJv
	beq ppVo
	lda #<PP_VOUT
	ldx #>PP_VOUT
ppVo:
	sec
	sbc evS
	sta evS
	txa
	sbc evS+1
	sta evS+1
	; the direction: v / r
	lda evLx
	sta tmp1
	lda evLx+1
	sta tmp2
	jsr ppUnit
	sta evQx
	lda evVx+1
	bpl ppVqx
	lda #0
	sec
	sbc evQx
	sta evQx
ppVqx:
	lda evLy
	sta tmp1
	lda evLy+1
	sta tmp2
	jsr ppUnit
	sta evQy
	lda evVy+1
	bpl ppVqy
	lda #0
	sec
	sbc evQy
	sta evQy
ppVqy:
	jmp ppApply

; evM (16 bits, signed) >> 3
ppSh3:
	ldx #3
ppSh3a:
	lda evM+1
	cmp #$80
	ror evM+1
	ror evM
	dex
	bne ppSh3a
	rts

; ---- log2 of an 8-bit (A) or 16-bit (A, X) unsigned value in log2's convention (256 * (log2 x - 8), signed 16 bits); a zero is $8000
ppLog8:
	ldx #0
ppLog16:
	cpx #0
	bne ppLg
	cmp #0
	beq ppLz
ppLg:
	jmp log2
ppLz:
	lda #0
	ldx #$80
	rts

; ---- ppHyp: evLn = the log of the length of a vector whose parts' logs are evLx, evLy: max + hyptab[(max - min) >> 2]
ppHyp:
	lda evLx
	cmp evLy
	lda evLx+1
	sbc evLy+1
	bvc ppHs
	eor #$80
ppHs:
	bmi ppHy	; Lx < Ly
	lda evLx	; max = Lx
	sta evLn
	lda evLx+1
	sta evLn+1
	lda evLx
	sec
	sbc evLy
	sta tmp1
	lda evLx+1
	sbc evLy+1
	jmp ppHk
ppHy:
	lda evLy
	sta evLn
	lda evLy+1
	sta evLn+1
	lda evLy
	sec
	sbc evLx
	sta tmp1
	lda evLy+1
	sbc evLx+1
ppHk:
	cmp #3
	bcs ppHbig
	lsr
	ror tmp1
	lsr
	ror tmp1
	ldx tmp1
	jmp ppHadd
ppHbig:
	ldx #191
ppHadd:
	lda hyptab,x
	clc
	adc evLn
	sta evLn
	bcc ppHr
	inc evLn+1
ppHr:
	rts

!endif

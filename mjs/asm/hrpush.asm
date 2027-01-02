; hrpush -- the player's wall collision (push_out), rewritten from the maths up. The old one (src/vicdoom.c, the cc65 output in vicdoom.asm) took each edge's length with a 24-bit square root,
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
;     fails (two walls closer than the radii allow) the last position stays. A wall's end next to an open portal (a jamb) is a smaller pillar (see PP_VIN), so that a narrow doorway can be walked through;
;   * the sector is changed when the player's point has crossed an open portal's line (between its ends); the portal's special is done then.
; Not kept from the old code: the open portals' ends are not pushed from (every portal end of the 8 levels is also the end of a solid wall, which pushes), the debug counters on the screen, and that a wall
; was solved once only.

PP_RIN = 512	; the radius at which a wall is touched (raw units)
PP_VIN = 384	; (the touch test below is L(384) = 150)	; the radius of a wall's end (a pillar): smaller than a face's, because of the doorway of level 1: 3.61 units (924 raw) between a wall's end and the face of another wall that meets the doorway at a right angle; 516 + 388 fits
PP_VOUT = 388
PP_ROUT = 516	; and the distance the player is put at: a little further, so that the next frame's compare of an unmoved player does not touch again

!segment BSS
ppMoved:
	!fill 1, 0	; a wall pushed the player in this call
ppHop:
	!fill 1, 0	; ppLocate: the hops left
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
	!fill 1, 0	; the number of walls (slots 0..), and the next free slot of the portals (12..)
ppNC:
	!fill 1, 0
pX1:
	!fill 20, 0	; the edges near the player, walls in slots 0..11 and open portals in 12..19: the start (units), the vector, (walls: the length's over-estimate, jamb flags: bit 0 the start is the end of an open portal, bit 1 the end is the start of one)
pY1:
	!fill 20, 0
pEx:
	!fill 20, 0
pEy:
	!fill 20, 0
pwLH:
	!fill 12, 0
pwJ:
	!fill 12, 0
pcEd:
	!fill 20, 0	; a portal's edge (global index) and the sector across
pcOt:
	!fill 20, 0
pvx:
	!fill 8, 0	; the current sector's vertices (units) and their outcodes against the player's box
pvy:
	!fill 8, 0
poc:
	!fill 8, 0
ppLoX:
	!fill 4, 0	; the box: biased (x + 128) unit coordinates, a vertex is left of / below it when v < Lo, right of / above it when v >= Hi: LoX, HiX, LoY, HiY (ppHiX = ppLoX + 1, ppLoY = ppLoX + 2)
ppK:
	!fill 1, 0
ppRun:
	!fill 1, 0
ppEvals:
	!fill 1, 0
evex:
	!fill 1, 0	; the edge being looked at: its vector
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

!segment RODATA
hyptab:
	!gen hyplog

!segment CODE

_push_out:
	lda #0
	sta ppNW
	sta ppMoved
	sta ppQ
	lda #12
	sta ppNC
	lda #1
	sta ppN
	lda _playerSector
	sta ppSec
	ldx #0	; the player's unit square (floor), as a box 2 units each way: a vertex v is out on the left when v <= h-3, on the right when v >= h+4
ppBox:
	lda _playerx+1,x
	eor #$80
	sec
	sbc #2
	sta ppLoX,x
	clc
	adc #6
	sta ppLoX+1,x
	inx
	inx
	cpx #4
	bcc ppBox
ppQloop:
	ldx ppQ
	lda ppSec,x
	inc ppQ
	jsr ppScan
	lda ppQ
	cmp ppN
	bcc ppQloop

; ---- resolve the walls
ppResolve:
	lda ppNW
	jeq ppCross
	lda #20
	sta ppEvals
	lda #0
	sta ppK
	sta ppRun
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
	dec ppEvals
	beq ppFail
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
ppFail:	; no way out within the looks (two walls too close for the radii): the last position stays, at most a few raw units inside one of them

; ---- the portals: has the player's point crossed one?
ppCross:
	lda #1
	sta evMode
	lda #12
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
	lda ppN
	cmp #2
	bcs ppLocate	; (the player's box touches a portal: see that the sector is the one the point is in)
	lda ppMoved
	bne ppLocate	; (or a push moved him: it can have carried him over a portal's line)
	rts

; ---- ppLocate: the sector of the player is the one his point is in. The sectors are convex, so the point is outside a sector when it is behind the line of one of its edges, wherever the edge's ends are (the
; test of ppCross, a portal crossed between its ends, misses a point that has gone past an end, round a vertex where three sectors meet, and it takes the portals of the sectors the box touches as if the player were in
; them). So: for each open portal of the player's sector, in order, if the point is behind its line (H < 0: ppEval, evMode 2) the sector across is the player's, its special is done, and the look goes round again,
; at most 8 times (a point on a vertex of a fan can go round).
ppLocate:
	lda #8
	sta ppHop
ppLoc:
	ldx _playerSector
	lda secNumVerts,x
	sta ppNv
	lda secBaseLo,x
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
ppLv:
	lax (ptr1),y
	lda vertX,x
	sta pvx,y
	lda vertY,x
	sta pvy,y
	iny
	cpy ppNv
	bne ppLv
	ldy #0
ppLe:
	sty ppI
	iny
	cpy ppNv
	bcc ppLj
	ldy #0
ppLj:
	sty ppJ
	ldy ppI
	jsr ppOpen	; C set: an open portal
	bcc ppLn
	ldx #0	; (the slot 0: the walls of the push are done with)
	jsr ppGeom
	lda #2
	sta evMode
	ldx #0
	jsr ppEval
	bcs ppLhop
ppLn:
	ldy ppI
	iny
	cpy ppNv
	bne ppLe
	rts
ppLhop:
	ldy ppI
	lda (ptr3),y
	sta _playerSector
	lax (ptr2),y
	jsr _doEdgeSpecial
	dec ppHop
	jne ppLoc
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
	lax (ptr1),y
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
	cmp ppLoX+1
	bcc ppVx0
	ldx #2
	bne ppVx0
ppVxl:
	ldx #1
ppVx0:
	stx tmp1
	lda tmp2
	ldx #0
	cmp ppLoX+2
	bcc ppVyl
	cmp ppLoX+3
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
	lda (ptr2),y	; the edge's global index
	sta ppEd
	lda (ptr3),y	; the sector across ($ff: none)
	sta ppOth
	cmp #$ff
	beq ppWall
	ldx ppEd
	lda doorStatus,x
	and #$0f
	bne ppWall	; a closed door
	lda edgeTex,x
	and #$f0
	cmp #$20
	jeq ppWall	; a window: its face blocks, the windowsill is never entered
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
	cpx #20
	jcs ppEnext
	jsr ppGeom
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
	; the length's over-estimate: max + min*7/16 + 3 (len <= max + 0.4142 min)
	lda pEx,x
	bpl ppAx
	eor #$ff
	clc
	adc #1
ppAx:
	sta tmp1
	lda pEy,x
	bpl ppAy
	eor #$ff
	clc
	adc #1
ppAy:
	sta tmp2
	cmp tmp1
	bcc ppMx	; |ey| < |ex|: max = tmp1, min = tmp2
	ldy tmp1	; swap
	sta tmp1
	sty tmp2
ppMx:
	lda tmp2	; min: min/2 - min/16 (7/16, a little more than 0.4142)
	lsr
	sta tmp3
	lsr
	lsr
	lsr
	eor #$ff
	sec
	adc tmp3
	clc
	adc tmp1
	adc #3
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
	lda tmp1
	bcc ppJn
	ora #2
ppJn:
	ldx ppNW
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
	lax (ptr2),y
	lda doorStatus,x
	and #$0f
	bne ppOn
	lda edgeTex,x
	and #$f0
	cmp #$20
	beq ppOn	; a window
	sec
	rts
ppOn:
	clc
	rts

; the current edge's start and vector from the vertex cache into slot X
ppGeom:
	ldy ppI
	lda pvx,y
	sta pX1,x
	lda pvy,y
	sta pY1,x
	ldy ppJ
	lda pvx,y
	sec
	sbc pX1,x
	sta pEx,x
	lda pvy,y
	sec
	sbc pY1,x
	sta pEy,x
	rts

; ---- ppEval: X = the slot of a wall (evMode 0) or an open portal (1). Wall: C set if the player was pushed. Portal: C set if his point is across it (between its ends).
ppEval:
	lda pEx,x
	sta evex
	lda pEy,x
	sta evey
	lda pwLH,x	; (a portal's: whatever follows the arrays, not used)
	sta evLH
	lda pwJ,x
	sta evJ
ppEv1:
	lda _playerx	; the player from the edge's start: the low byte is his, the high byte his minus the start's (units)
	sta evpx
	lda _playerx+1
	sec
	sbc pX1,x
	sta evpx+1
	lda _playery
	sta evpy
	lda _playery+1
	sec
	sbc pY1,x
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
	; a wall: out of reach if H >= 512 * (the length's over-estimate): H >> 9 >= evLH (the over-estimate is under 256)
	lda evH+2
	bmi ppEv2
	cmp #2
	bcs ppEvR
	lsr
	lda evH+1
	ror
	cmp evLH
	bcc ppEv2
ppEvR:
	clc
	rts
ppEvC:
	lda evH+2	; a portal: only a player behind its line can have crossed it
	bmi ppEvC2
	clc
	rts
ppEvC2:
	lda evMode
	cmp #2
	jne ppEv2
	sec	; (evMode 2, ppLocate: behind the line is all it asks, wherever the edge's ends are)
	rts
ppEv2:
	; the logs of |ex|, |ey| and the length
	lda evex
	jsr ppLogS8
	sta evLx
	stx evLx+1
	lda evey
	jsr ppLogS8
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
	jmi ppVert1	; before the edge's start: its first vertex
	ora evD+1
	jeq ppFace	; D < 256: inside
	lda evLn	; D >> 8 < len^2 <=> log2(D >> 8) < 2 log2 len (log2's convention: L(D>>8) < 2 L(len) + 2048)
	asl
	sta tmp3
	lda evLn+1
	rol
	clc
	adc #>2048
	sta tmp4
	lda evD+1
	ldx evD+2
	jsr log2
	cmp tmp3
	txa
	sbc tmp4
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
ppNormal:
	; the unit normal (ey, -ex) / len in s.7: exp2(L(|e.|) - L(len)) / 2, at most 127
	lda evLy
	ldx evLy+1
	jsr ppUnit
	ldx evey
	bpl ppQxp
	eor #$ff
	clc
	adc #1
ppQxp:
	sta evQx
	lda evLx
	ldx evLx+1
	jsr ppUnit
	ldx evex	; -ex: the sign flips
	bmi ppQyp
	eor #$ff
	clc
	adc #1
ppQyp:
	sta evQy
; ---- ppApply: the push of size evS (positive 16 bits) along (evQx, evQy)/128: the player moves by evS * q >> 7
ppApply:
	lda #1
	sta ppMoved
	lda evQx
	ldy #0
	jsr ppAp
	lda evQy
	ldy #2
	jsr ppAp
	sec
	rts

; A = the component of the direction, Y = 0 (x) or 2 (y): the player's coordinate (zero page _playerx + Y) gets evS * A >> 7
ppAp:
	sty tmp3
	jsr _fastMultiplySetup16x8e24
	lda evS
	ldx evS+1
	jsr _fastMultiply16x8e24
	asl	; the 24-bit product >> 7: bit 7 of the low byte into the carry
	txa
	rol
	sta tmp1
	lda sreg
	rol
	sta tmp2
	ldy tmp3
	lda _playerx,y
	clc
	adc tmp1
	sta _playerx,y
	lda _playerx+1,y
	adc tmp2
	sta _playerx+1,y
	rts

ppNoTouch:
	clc
	rts

; ---- ppDist: evS = |H| / len (unsigned, raw), evNeg = the sign of H: the distance from the line, from the exact H (made positive here) and the length's log
ppDist:
	lda evH+2
	sta evNeg
	bpl ppHq
	lda #0
	sec
	sbc evH
	sta evH
	lda #0
	sbc evH+1
	sta evH+1
	lda #0
	sbc evH+2
	sta evH+2
ppHq:
	; d = |H| / len = exp2(L(|H| top 16 bits) - L(len)) (minus 8 octaves when the top 16 bits are the low two bytes)
	lda evH+2
	beq ppHlow
	lda evH+1
	ldx evH+2
	jsr log2
	jmp ppHd
ppHlow:
	lda evH+1
	ora evH
	bne ppHl2
	tax	; H = 0: the distance is 0
	beq ppHz
ppHl2:
	lda evH
	ldx evH+1
	jsr ppLog16
	tay	; (A, X) = L(H) of the low 16 bits; minus 8 octaves
	txa
	sec
	sbc #8
	tax
	tya
ppHd:
	sec
	sbc evLn
	tay
	txa
	sbc evLn+1
	tax
	tya
	jsr exp2
ppHz:
	sta evS	; d (unsigned, raw)
	stx evS+1
	rts

; ---- ppUnit: A, X = L(|component|), (the length is in evLn): A = 127 * |component| / len (0..127); 0 for a component of 0 (the log -4096)
ppUnit:
	cpx #$f0
	beq ppUz
	sec
	sbc evLn
	tay
	txa
	sbc evLn+1
	tax
	tya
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

; ---- the player's old position in front of the edge? C set if so (H >= 0). (The player's vector from the edge's start is not needed any more: it is the old position's here.)
ppOldFront:
	lda _playeroldx
	sta evpx
	lda _playeroldx+1	; old - start = old - (new - the player's vector from the start), in units
	sec
	sbc _playerx+1
	clc
	adc evpx+1
	sta evpx+1
	lda _playeroldy
	sta evpy
	lda _playeroldy+1
	sec
	sbc _playery+1
	clc
	adc evpy+1
	sta evpy+1
	lda evey
	jsr _fastMultiplySetup16x8e24
	lda evpx
	ldx evpx+1
	jsr _fastMultiply16x8e24
	sta evM
	stx evM+1
	lda sreg
	sta evM+2
	lda evex
	jsr _fastMultiplySetup16x8e24
	lda evpy
	ldx evpy+1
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
	lda evpx+1	; the end: p - e * 256 (the player's vector from the start is not needed again)
	sec
	sbc evex
	sta evpx+1
	lda evpy+1
	sec
	sbc evey
	sta evpy+1
	jmp ppVertGo
ppVert1:
	lda evJ
	and #1
	sta evJv
ppVertGo:
	lda evMode	; a portal's ends are not pushed from
	jne ppNoTouch
	; |vx|, |vy| (16 bits): outside 512 in either -> no touch
	lda evpx
	ldx evpx+1
	jsr ppAbs16
	cpx #2
	jcs ppNoTouch
	sta evM
	stx evM+1
	lda evpy
	ldx evpy+1
	jsr ppAbs16
	cpx #2
	jcs ppNoTouch
	jsr ppLog16	; the logs of the two magnitudes, then the radius
	sta evLy
	stx evLy+1
	lda evM
	ldx evM+1
	jsr ppLog16
	sta evLx
	stx evLx+1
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
	beq ppVok
	; a long step can land just past a wall's end, and the radial push would then put the player on the far side of it: when the old position and the new one are on opposite sides of the vertex
	; (v_old . v_new < 0, v_old >> 3 is a signed byte) the player stays where he was
	lda _playeroldx
	sec
	sbc _playerx
	sta evM
	lda _playeroldx+1
	sbc _playerx+1
	sta evM+1
	lda evpx
	ldx evpx+1
	jsr ppDot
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
	lda evpy
	ldx evpy+1
	jsr ppDot
	clc
	adc evD
	txa
	adc evD+1
	lda sreg
	adc evD+2
	bpl ppVok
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
	ldx evLx+1
	jsr ppUnit
	ldx evpx+1
	bpl ppVqx
	eor #$ff
	clc
	adc #1
ppVqx:
	sta evQx
	lda evLy
	ldx evLy+1
	jsr ppUnit
	ldx evpy+1
	bpl ppVqy
	eor #$ff
	clc
	adc #1
ppVqy:
	sta evQy
	jmp ppApply

; A, X = a 16-bit signed value: its absolute value
ppAbs16:
	cpx #$80
	bcc ppAb1
	eor #$ff
	clc
	adc #1
	pha
	txa
	eor #$ff
	adc #0
	tax
	pla
ppAb1:
	rts

; the product of v (A, X) and ((v + evM) >> 3), evM = old - new (16 bits, signed): the second as a signed byte (24 bits in A, X, sreg)
ppDot:
	sta tmp1
	stx tmp2
	clc
	adc evM
	sta evM
	txa
	adc evM+1
	sta evM+1
	ldx #3
ppDs:
	lda evM+1
	cmp #$80
	ror evM+1
	ror evM
	dex
	bne ppDs
	lda evM
	jsr _fastMultiplySetup16x8e24
	lda tmp1
	ldx tmp2
	jmp _fastMultiply16x8e24

; ---- log2 of an 8-bit (A) or 16-bit (A, X) unsigned value in log2's convention (256 * (log2 x - 8), signed 16 bits); a zero is $f000
ppLogS8:	; the log of the absolute value of a signed byte
	bpl ppLog8
	eor #$ff
	clc
	adc #1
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
	ldx #$f0
	rts

; ---- ppHyp: evLn = the log of the length of a vector whose parts' logs are evLx, evLy: max + hyptab[(max - min) >> 2] (a zero part's log is -4096, far under any other: the differences never overflow)
ppHyp:
	lda evLx
	sec
	sbc evLy
	sta tmp1
	lda evLx+1
	sbc evLy+1
	bmi ppHy	; Lx < Ly
	ldx evLx
	stx evLn
	ldx evLx+1
	stx evLn+1
ppHk:
	cmp #3
	ldx #191
	bcs ppHadd
	lsr
	ror tmp1
	lsr
	ror tmp1
	ldx tmp1
ppHadd:
	lda hyptab,x
	clc
	adc evLn
	sta evLn
	bcc ppHr
	inc evLn+1
ppHr:
	rts
ppHy:
	ldx evLy
	stx evLn
	ldx evLy+1
	stx evLn+1
	eor #$ff
	sta tmp2
	lda tmp1
	eor #$ff
	clc
	adc #1
	sta tmp1
	lda tmp2
	adc #0
	jmp ppHk


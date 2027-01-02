; hrmove -- the objects' collision test (try_move of src/p_enemy.c), by hand. Where would an object be after a step of (dx, dy) raw units: the sector it ends up in, or $ff when the step would run into a wall.
; Called by P_TryMove (a monster's step: P_Move; a fireball's: A_Fly) with the step in _try_move_args+2, +3 (dx) and A, X (dy); the object is objIndex.
; The numbers are the old code's, test for test (tools/movetest.mjs plays 190,000 steps from both and compares the results): for each edge of the object's sector, in order,
;   height   = hi16(px * ey) - hi16(py * ex)      the new position (px, py from the edge's start, raw units) against the edge's line: about (distance in units) * (length in units)
;   if height < len (within one unit of the line, or behind it) and the step goes towards the edge (hi16(dx * ey) - hi16(dy * ex) <= 0):
;     distance = hi16(px * ex) + hi16(py * ey)    along the edge, times its length; len2 = len * len
;     an open portal with distance in (len, len2 - len): the sector across if height <= 0 (the step crosses it), else the object's own (a first match returns at once)
;     else the edge is a wall (or a door that is shut, or a portal's extent beyond the middle) with distance in (-len, len2 + len): the step is blocked, and the walk goes on over the other edges (a portal later may still win)
; (hi16 = what fastMultiply16x8 returns: the product's bits 8..23, give or take one: the routine does not carry out of the low byte, so the same routine is used.)
; What is different from the cc65 code: no calls to the getters (the sector's vertices, edges and neighbours are read through pointers), the first test is the height (the second a product of the step, only
; for the edges within a unit), the edge's end is the next edge's start, the multiplier setups are shared where the products allow it.

!segment BSS
mvI:
	!fill 1, 0	; the edge
mvN:
	!fill 1, 0	; the sector's number of edges
mvCur:
	!fill 1, 0	; the object's sector
mvRet:
	!fill 1, 0	; what to return when no edge says otherwise: the sector, or $ff once a wall is in the way
mvLen:
	!fill 1, 0	; the edge's length (units)
mvV1x:
	!fill 1, 0	; the edge's start (units); the end of this edge is the start of the next
mvV1y:
	!fill 1, 0
mvNx:
	!fill 1, 0
mvNy:
	!fill 1, 0
mvEx:
	!fill 1, 0	; the edge's vector (units, signed bytes)
mvEy:
	!fill 1, 0
mvTx:
	!fill 2, 0	; the object's new position (raw)
mvTy:
	!fill 2, 0
mvH:
	!fill 2, 0	; height
mvQ:
	!fill 2, 0	; distance
mvL2:
	!fill 2, 0	; len * len
mvFly:
	!fill 1, 0	; the object is a fireball (an imp's shot): it flies through a window

!segment CODE

_try_move:
	sta _try_move_args
	stx _try_move_args+1
	clc
	ldy _objIndex
	adc objYlo,y	; the new position: the object's plus the step
	sta mvTy
	txa
	adc objYhi,y
	sta mvTy+1
	lda #$00
	ldx objType,y
	cpx #$19
	bne mvF1
	lda #$01
mvF1:
	sta mvFly
	lda _try_move_args+2
	clc
	adc objXlo,y
	sta mvTx
	lda _try_move_args+3
	adc objXhi,y
	sta mvTx+1
	lda objSec,y
	sta mvCur
	sta mvRet
	tax
	lda secNumVerts,x
	sta mvN
	jsr secSlots	; the sector's slots: vertices, edges, the sector across
	ldy #0
	sty mvI
	lax (ptr1),y
	lda vertX,x
	sta mvV1x
	lda vertY,x
	sta mvV1y
mvLoop:
	ldy mvI	; the edge's end: the next vertex
	iny
	cpy mvN
	bcc mvE1
	ldy #0
mvE1:
	lax (ptr1),y
	lda vertX,x
	sta mvNx
	sec
	sbc mvV1x
	sta mvEx
	lda vertY,x
	sta mvNy
	sec
	sbc mvV1y
	sta mvEy
	; height = hi16(px * ey) - hi16(py * ex), px, py: the new position from the edge's start (the low byte is the position's, the high byte minus the start's, in units).
	; A product with a multiplier of 0 is 0, and most edges are axis-aligned: their other product is skipped.
	lda mvEx
	beq mvHz1
	jsr _fastMultiplySetup16x8
	lda mvTy+1
	sec
	sbc mvV1y
	tax
	lda mvTy
	jsr _fastMultiply16x8
	sta mvH
	stx mvH+1
	jmp mvH2
mvHz1:
	sta mvH
	sta mvH+1
mvH2:
	lda mvEy
	beq mvHz2
	jsr _fastMultiplySetup16x8
	lda mvTx+1
	sec
	sbc mvV1x
	tax
	lda mvTx
	jsr _fastMultiply16x8
	sec
	sbc mvH
	sta mvH
	txa
	sbc mvH+1
	sta mvH+1
	jmp mvH3
mvHz2:
	sec
	sbc mvH
	sta mvH
	lda #0
	sbc mvH+1
	sta mvH+1
mvH3:
	ldy mvI	; the edge's length (units)
	lax (ptr2),y
	lda edgeLen,x
	sta mvLen
	lda mvH	; height < len ?
	cmp mvLen
	lda mvH+1
	sbc #0
	jpl mvNext
	; the step towards the edge: hi16(dx * ey) - hi16(dy * ex) <= 0
	lda mvEy
	beq mvDz1
	jsr _fastMultiplySetup16x8
	lda _try_move_args+2
	ldx _try_move_args+3
	jsr _fastMultiply16x8
	sta mvQ
	stx mvQ+1
	jmp mvD2
mvDz1:
	sta mvQ
	sta mvQ+1
mvD2:
	lda mvEx
	beq mvD3
	jsr _fastMultiplySetup16x8
	lda _try_move_args
	ldx _try_move_args+1
	jsr _fastMultiply16x8
	sta tmp1
	stx tmp2
	lda mvQ
	sec
	sbc tmp1
	sta mvQ
	lda mvQ+1
	sbc tmp2
	jmp mvD4
mvD3:
	lda mvQ+1
mvD4:
	bmi mvToward
	ora mvQ
	jne mvNext
mvToward:
	lda mvEx	; distance = hi16(px * ex) + hi16(py * ey)
	beq mvS1z
	jsr _fastMultiplySetup16x8
	lda mvTx+1
	sec
	sbc mvV1x
	tax
	lda mvTx
	jsr _fastMultiply16x8
	sta mvQ
	stx mvQ+1
	jmp mvS2
mvS1z:
	sta mvQ
	sta mvQ+1
mvS2:
	lda mvEy
	beq mvS3
	jsr _fastMultiplySetup16x8
	lda mvTy+1
	sec
	sbc mvV1y
	tax
	lda mvTy
	jsr _fastMultiply16x8
	clc
	adc mvQ
	sta mvQ
	txa
	adc mvQ+1
	sta mvQ+1
mvS3:
	lda mvLen	; len2 = len * len
	jsr _fastMultiplySetup8x8
	lda mvLen
	jsr _fastMultiply8x8
	sta mvL2
	stx mvL2+1
	ldy mvI	; an open portal: the sector across, not a wall and not a door that is shut
	lda (ptr3),y
	cmp #$ff
	beq mvWall
	lax (ptr2),y
	lda doorStatus,x
	and #$0f
	bne mvWall
	lda edgeTex,x
	and #$f0
	cmp #$20	; the type 2: a window
	bne mvPt
	lda mvFly
	jeq mvWall	; a window blocks a step, but not a fireball's
mvPt:
	lda mvLen	; distance > len
	cmp mvQ
	lda #0
	sbc mvQ+1
	bpl mvWall
	lda mvL2	; distance < len2 - len
	sec
	sbc mvLen
	sta tmp1
	lda mvL2+1
	sbc #0
	sta tmp2
	lda mvQ
	cmp tmp1
	lda mvQ+1
	sbc tmp2
	bpl mvWall
	ldx #0	; within the portal: across it when the step crosses its line (height <= 0), else the object's own sector
	lda mvH+1
	bmi mvAcross
	ora mvH
	bne mvOwn
mvAcross:
	lda (ptr3),y
	rts
mvOwn:
	lda mvCur
	rts
mvWall:
	lda mvQ	; distance > -len
	clc
	adc mvLen
	sta tmp1
	lda mvQ+1
	adc #0
	bmi mvNext
	ora tmp1
	beq mvNext
	lda mvL2	; distance < len2 + len
	clc
	adc mvLen
	sta tmp1
	lda mvL2+1
	adc #0
	sta tmp2
	lda mvQ
	cmp tmp1
	lda mvQ+1
	sbc tmp2
	bpl mvNext
	lda #$ff
	sta mvRet
mvNext:
	lda mvNx
	sta mvV1x
	lda mvNy
	sta mvV1y
	inc mvI
	lda mvI
	cmp mvN
	jcc mvLoop
	ldx #0
	lda mvRet
	rts

; ---- a door that shuts on a monster ----
; A monster in the doorway when the door shuts is inside the wall (a snapshot had one at the end of a door's line, outside every sector, where every step towards a wall is refused: it never moved again). The original
; comment, "should just get pushed out", holds for the player (hrpush) only. _doorKill, called with the door's edge in A right after the door is shut: for each live monster (an imp ... : objType < 5, with its mobj) in the
; door's two sectors, a step of nothing (_try_move: the test of an object against its sector's edges, "within a unit of the line or behind it" is a wall) is run with the door shut and then with it open; the monsters
; that only the shut door blocks are killed (_p_enemy_damage: the death state and sound). The door is shut again when it returns. A monster that stands next to another wall is not the door's doing: not touched.
!segment BSS
dkE:
	!fill 1, 0	; the door's edge
dkO:
	!fill 1, 0	; the object

!segment CODE
_doorKill:
	sta dkE
	tay
	lda edgeSec2,y
	pha
	lda edgeSec1,y
	jsr dkSector
	pla
dkSector:
	cmp #64	; $ff: no sector
	bcs dk_rts
	tay
	lda sectorFirstObj,y
dk_l:
	cmp #$ff
	beq dk_rts
	sta dkO
	tay
	lda objType,y
	cmp #5
	bcs dk_n	; not a monster
	ldx mobjForObj,y
	lda mobjAllocated,x
	beq dk_n
	tya
	cmp objForMobj,x
	bne dk_n	; (an object that never woke has mobj 0, which is another's)
	sty _objIndex
	jsr dkTest	; the shut door
	cmp #$ff
	bne dk_n	; it does not block this one
	ldx dkE
	lda #0
	sta doorStatus,x
	jsr dkTest	; the door open
	tay
	ldx dkE
	lda #1
	sta doorStatus,x
	cpy #$ff
	beq dk_n	; blocked without the door: a wall of its own
	lda dkO
	sta _p_enemy_damage_args+1
	lda #100
	jsr _p_enemy_damage
dk_n:
	ldy dkO
	lda sectorNextObj,y
	jmp dk_l
dk_rts:
	rts
dkTest:	; a step of nothing for the object _objIndex: $ff when it is blocked, else its sector
	lda #0
	sta _try_move_args+2
	sta _try_move_args+3
	tax
	jmp _try_move

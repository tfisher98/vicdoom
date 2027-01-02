; hrwalls -- HALFRES=1 (with CHARQUAD=1 LINWALL=1): the portal walk and the walls, rewritten by hand from src/display_geometry.c (drawSpans, ffeis, drawDoor, drawWall), not the cc65 output.
;
; The numbers are the old code's (the replays of tools/scenereplay.mjs must equal the old build's, column for column); what changed is how they are held and walked:
;   * the sectors' edges are flat struct-of-arrays slots (mapAsm.asm _mapConvert): the walk reads `lda slotEdge,y` / `lda slotOther,y` with Y the local index (the loads' operands are set to the sector's first slot once per sector), no getEdgeIndex call
;   * every variable is the size of its range: columns are bytes (the screen column + 40, 0..80, in the wall loop; a signed -40..40 on the span stack), edges, sectors and local indices are bytes (a slot number is not: 258 slots in the biggest level),
;     the transformed vertices are 16-bit, the wall's ray numbers are 16-bit (numer, denom, and their steps dy >> 5 (-2048..2047)), the texture coordinate U is 8.8 in 16 bits (t is a byte)
;   * ffeis reads one depth class per vertex (xfvertCls: 0 behind the camera, 1 on its plane, 2 in front), not a 16-bit compare of its y
;   * the column loop does no calls in the steady state: the height line and the texture coordinate step in place, and the column's cells (cqH, the texture pointer; a column is taken when its height is not 0) are stored inline
;     (what drawColumn does)
; Types of the walk: a screen x is a signed byte (the span's columns -40..40, a vertex's -64..63); every difference of two of them is within +-104, so a plain sbc with its N flag is the signed compare.
!ifopt HALFRES=1

!segment BSS
_dwHole:
	!fill 1, 0	; drawWall drew nothing because the ray of its first column does not meet it (denom <= 0): the next edge may own that column
_dwHoleCnt:
	!fill 1, 0

; the span walk
hsTop:
	!fill 1, 0	; the span stack's top, -1 .. 10
hsSec:
	!fill 1, 0	; the sector being walked
hsXL:
	!fill 1, 0	; its span, columns (signed)
hsXR:
	!fill 1, 0
hsN:
	!fill 1, 0	; its number of edges
hsCurI:
	!fill 1, 0	; the current edge: its local index (the transformed vertices' index and the edge arrays')
hsNxtI:
	!fill 1, 0	; the next edge's
hsCurX:
	!fill 1, 0	; the column the walk is at (signed)
hsNxtX:
	!fill 1, 0	; the column the current edge ends at
hsG:
	!fill 1, 0	; the current edge's global index
hsThat:
	!fill 1, 0	; the sector across it, $ff for a wall
hsFoM:
	!fill 1, 0	; hsFfO: the mirrored column of the vertex behind the camera
hmY:
	!fill 1, 0	; hsMirror's
hmSg:
	!fill 1, 0
hmLq:
	!fill 1, 0
hmEq:
	!fill 1, 0

; the wall
dwFast:
	!fill 1, 0	; the columns of the block that need no ray numbers: 4 after an anchor whose next four columns are all inside the wall (hwTexNext), counting down; 0: the exact stepping
dwNst4:
	!fill 2, 0	; 4 * the numer's step and the denom's, once a wall (hwFirst): the anchors are four columns on
dwDst4:
	!fill 2, 0
dwWrap:
	!fill 1, 0	; hwTexNext: how many of the anchor's two sums (numer + 4 nstep, denom - 4 dstep) wrapped in 16 bits
dwTex:
	!fill 1, 0	; the edge's texture byte
dwTexIdx:
	!fill 1, 0	; the texture (0..7)
dwFit:
	!fill 1, 0	; 0: texture coordinate from the wall's length, 1: from t only (techwall, switch, door), 2: a jamb (texI fixed)
dwJamb:
	!fill 1, 0	; a jamb's texI
dwPage:
	!fill 1, 0	; the texture's page in bank 1 (cqTexPage)
dwLen:
	!fill 1, 0	; the edge's length
dwCL:
	!fill 1, 0	; the wall's first column + 40, and the one past its last: 0..80
dwCR:
	!fill 1, 0
dwC:
	!fill 1, 0	; the column being drawn + 40
dwX1:
	!fill 2, 0	; the first vertex in view space, and the edge's vector
dwY1:
	!fill 2, 0
dwY2:
	!fill 2, 0
dwDx:
	!fill 2, 0
dwDy:
	!fill 2, 0
dwNum:
	!fill 2, 0	; the ray's numer and denom at the current column, their steps per column
dwDen:
	!fill 2, 0
dwNst:
	!fill 2, 0
dwDst:
	!fill 2, 0
dwCurY:
	!fill 2, 0	; the depth at the column the line is set from
dwT:
	!fill 1, 0	; t = numer / denom as a byte, 255 at the far end
dwT0:
	!fill 2, 0	; scratch
; the height line: its value 8.16 in 24 bits (hwW+2 = the rows), |step| per column, its direction, the height at the far end
hwOk:
	!fill 1, 0	; 0: no line yet (the next column with a depth sets it), 1: hwW steps
hwDir:
	!fill 1, 0	; 0: the height grows to the right, 1: it falls
hwW:
	!fill 3, 0
hwD:
	!fill 3, 0
hwWeOk:
	!fill 1, 0	; hwWe is made (hwWeCalc): at the first column past the wall's far end, if there is one
hwWe:
	!fill 3, 0	; the height at the wall's far end (y1 + dy), 8.16; 0 when that is behind the camera
hwV:
	!fill 2, 0	; a log (8.8) under construction
hwR:
	!fill 3, 0	; exp2_24's result
; the texture coordinate U (8.8 steps of 1/32 texel): exact at anchors 4 columns apart, a straight line between
dwU:
	!fill 2, 0	; at the current column
dwdU:
	!fill 2, 0	; its step per column (signed)
dwUb:
	!fill 2, 0	; at the next anchor
dwCnt:
	!fill 1, 0	; columns since the anchor
dwEx:
	!fill 1, 0	; 1: the next anchor is past the wall's far end: exact U in every column
dwTn:
	!fill 2, 0	; numer and denom to take U of
dwTd:
	!fill 2, 0

!segment BSS
; WINDOWS (see the README): the face of a window edge is a wall of the window texture beside the columns seen through, and drawn again by the pass over them (the wall setup, each column into its pair); the window is queued with the
; transparent objects (transO = $80 + its index) and drawn when the queue reaches it, back to front
wnOff:
	!fill 1, 0	; 1: a window is drawn as a plain wall (tools/winsweep.mjs CHECK=2 compares the columns outside the window with and without it)
wnN:
	!fill 1, 0	; the windows of the frame
wnAny:
	!fill 1, 0	; a frame had a window: the next one puts back cqREa (20) in all the pairs
wnS:
	!fill 1, 0	; the first column scanned: the one left of the span (or the span's first)
wnXa:
	!fill 4, 0	; a window's columns [wnXa, wnXb) (0..80)
wnXb:
	!fill 4, 0
wnP:
	!fill 1, 0	; the pair being drawn
wnML:
	!fill 1, 0	; its left and right column: a column of the face (1) or not (0)
wnMR:
	!fill 1, 0
wnKn:
	!fill 1, 0	; the rows of the black band (from the horizon), where the face begins
wnB:
	!fill 1, 0	; the sector beyond the windowsill
wnF:
	!fill 1, 0	; the windowsill's slot of the face
wnFok:
	!fill 1, 0	; 1: the far edge is usable (its vertices are in front, it meets the face's span)
wnSl:
	!fill 1, 0	; the far edge's screen columns (signed), and what of them is inside the face's span
wnSr:
	!fill 1, 0
wnQl:
	!fill 1, 0
wnQr:
	!fill 1, 0
wnT0:
	!fill 1, 0	; the columns (0..80) the sector beyond is seen through
wnT1:
	!fill 1, 0
wnC:
	!fill 1, 0
wnKf:
	!fill 1, 0	; the rows of the far opening: (height + 3) / 4
wnL0:
	!fill 2, 0	; the edge's span (hsCurX, hsNxtX) while the window's parts are walked
wnSv:
	!fill 4, 0
hwSx:
	!fill 1, 0
hwSy:
	!fill 1, 0
hwTx:
	!fill 2, 0
hwTy:
	!fill 2, 0
hwT1:
	!fill 2, 0
hwT2:
	!fill 2, 0
hwT3:
	!fill 2, 0
dwFarOnly:
	!fill 1, 0	; hsDrawWall only finds the height of each column (the far edge of a window): T0, T1 and the rows of the far opening, cqREa
wnFc:
	!fill 1, 0	; the colour cell of the window's pairs: the face's (the edge's texture's)
wnClip:
	!fill 1, 0	; the transparent objects drawn now are behind a window (until its entry of the queue): their rows end at the pair's cqREa
dwWin:
	!fill 1, 0	; the edge is a window's face: hsDrawWall draws it with the window texture (CQ_WINTEX)
dwLayer:
	!fill 1, 0	; the face seen through: 1 the walk (heights only: the pair's rows are found), 2 the pass (the whole setup, each column into its pair and the pair drawn; the steady path only)
wnKp:
	!fill 1, 0	; hwFarLoop: the pair whose rows (cqREa) were set last
hsSkyF:
	!fill 1, 0	; the sector being drawn (hsSec) has the skybox (its colour scheme is 2 or 3): hsDrawWall marks the pairs of its walls
wnSk:
	!fill 4, 0	; per window: bit 0 the near room has the skybox (over the face), bit 1 the room beyond has (through the opening)
wnSkC:
	!fill 1, 0	; the window the pass is drawing: its wnSk
hwSkyE:
	!fill 1, 0
hwHoleC:
	!fill 1, 0	; the first column of the wall last set up (hsDrawWall): the hole of hsWallEdge
wnG:
	!fill 4, 0	; a window of the frame: its edge (hsG), the edge's transformed vertices as the setup took them (wnV0 ..: dwX1, dwY1, dwY2, dwDx, dwDy; the sectors after it transform over the slots); the columns seen through it are wnXa .. wnXb: what the pass needs to run the wall's own setup again
wnV0:
	!fill 4, 0
wnV1:
	!fill 4, 0
wnV2:
	!fill 4, 0
wnV3:
	!fill 4, 0
wnV4:
	!fill 4, 0
wnV5:
	!fill 4, 0
wnV6:
	!fill 4, 0
wnV7:
	!fill 4, 0
wnV8:
	!fill 4, 0
wnV9:
	!fill 4, 0
wnHt:
	!fill 1, 0	; the pass: the height and the texture column of the face column being stored
wnYt:
	!fill 1, 0

!segment CODE

; ---------------------------------------------------------------
; void drawSpans(void): the portal walk. The stack holds the sectors still to draw with the columns they are seen through. A sector: its objects, its vertices to the screen, the edge that
; covers the span's first column, then the edges one after the other across the span: a wall is drawn, a portal pushes the sector behind it with the columns the edge covers, a closed door is drawn
; and covers its columns
; ---------------------------------------------------------------
_drawSpans:
	lda #$00
	sta wnN	; no window yet
	ldx wnAny
	beq ds_nm
	sta wnAny
	ldx #$27
ds_cn:
	lda #$ff
	sta cqREa,x
	dex
	bpl ds_cn
	lda #$00
ds_nm:
	lda #$00	; no window in this frame yet (the pair routine of the pass skips its test)
	sta cqWin
	lda #$00
	sta hsTop
	lda _playerSector
	sta _spanStackSec
	lda #(256-BV_HW)
	sta _spanStackL
	lda #BV_HW
	sta _spanStackR
	jsr _preTransformSectors
hsPop:
	ldy hsTop
	bpl hsGo
	rts
hsGo:
	lda _spanStackSec,y
	sta hsSec
	lda _spanStackL,y
	sta hsXL
	lda _spanStackR,y
	sta hsXR
	dec hsTop
	ldx hsSec
	jsr hsSkyOf
	sta hsSkyF
	lda hsSec
	sta _drawObjectsInSector_args+2
	lda hsXL
	sta _drawObjectsInSector_args+1
	lda hsXR
	jsr _drawObjectsInSector
	lda hsSec
	jsr _transformSectorToScreenSpace
; the sector's slots: the two loads of the edge walk take their operands (the sector's first slot + the array) from here
	ldx hsSec
	lda secNumVerts,x
	sta hsN
	clc
	lda secBaseLo,x
	adc #<slotEdge
	sta hsEdgeLd+1
	lda secBaseHi,x
	adc #>slotEdge
	sta hsEdgeLd+2
	clc
	lda secBaseLo,x
	adc #<slotOther
	sta hsOtherLd+1
	lda secBaseHi,x
	adc #>slotOther
	sta hsOtherLd+2
; ffeis: the first edge (local index in Y) that covers the span's first column, none: the sector is behind
	ldy #0
	cpx _playerSector
	bne hsFfO
; in the sector the player is in: the edges that clip the camera plane are taken as facing the player
hsFfP:
	cpy hsN
	jcs hsPop
	tya
	tax
	inx
	cpx hsN
	bne hsFfP1
	ldx #0
hsFfP1:
	lda xfvertScreenX,x	; sx2 > xL ?
	sec
	sbc hsXL
	beq hsFfP2
	bmi hsFfP2
	lda xfvertScreenX,y	; sx1 <= xL, or ty1 <= 0 and ty2 > 0: this edge
	sec
	sbc hsXL
	jeq hsFound
	jmi hsFound
	lda xfvertCls,y
	cmp #2
	bcs hsFfPn
	lda xfvertCls,x
	cmp #2
	jeq hsFound
	bne hsFfPn
hsFfP2:
	lda xfvertScreenX,y	; sx2 <= xL: sx1 <= xL and ty1 > 0 and ty2 <= 0
	sec
	sbc hsXL
	beq hsFfP3
	bpl hsFfPn
hsFfP3:
	lda xfvertCls,y
	cmp #2
	bne hsFfPn
	lda xfvertCls,x
	cmp #2
	jcc hsFound
hsFfPn:
	iny
	bne hsFfP
; any other sector: sx1 <= xL, sx2 > xL and one of the ends not behind the camera. None: hsFfX (the span's first column can be one the sector's edges start after: see there)
hsFfO:
	cpy hsN
	jcs hsFfX
	tya
	tax
	inx
	cpx hsN
	bne hsFfO1
	ldx #0
hsFfO1:
	lda xfvertScreenX,y
	sec
	sbc hsXL
	beq hsFfO2
	bpl hsFfOn
hsFfO2:
	lda xfvertScreenX,x
	sec
	sbc hsXL
	beq hsFfOn
	bmi hsFfOn
; (the screen column of a vertex behind the camera is the far end on its own side of the view, which is where an edge to it goes only if it faces the eye: one that crosses the camera plane on the
; other side is facing away, and taken for a front edge it sends the walk back the way it came, round a vertex where three sectors meet, for ever. hsMirror: where the vertex would be in front)
	lda xfvertCls,y
	beq hsFoSB	; the start is behind the camera
	lda xfvertCls,x
	bne hsFound	; neither is
	lda xfvertCls,y	; the end is behind: the start in front: a front edge if the end, mirrored, is left of the start; the start on the camera plane: nothing of the edge is in front of the camera
	cmp #$02
	bne hsFfOn
	tya
	pha
	txa
	tay
	jsr hsMirror
	sta hsFoM
	pla
	tay
	lda hsFoM
	sec
	sbc xfvertScreenX,y
	bmi hsFound
	bpl hsFfOn	; (always)
hsFoSB:
	lda xfvertCls,x
	beq hsFfOn	; both behind
	cmp #$02
	bne hsFfOn	; (the end on the plane: nothing of the edge is in front)
	txa	; the start is behind, the end in front: a front edge if the start, mirrored, is right of the end
	pha
	tya
	pha
	jsr hsMirror
	sta hsFoM
	pla
	tay
	pla
	tax
	lda hsFoM
	sec
	sbc xfvertScreenX,x
	beq hsFfOn
	bmi hsFfOn
	bpl hsFound	; (always)
hsFfOn:
	iny
	bne hsFfO
hsFound:
	sty hsCurI
	lda hsXL
	sta hsCurX
; the edges across the span
hsWalk:
	lda hsCurX
	cmp hsXR
	jeq hsPop
	ldy hsCurI	; the next edge: the next of the sector, the first after the last
	iny
	cpy hsN
	bne hsW2
	ldy #0
hsW2:
	sty hsNxtI
	lda xfvertScreenX,y	; where it ends: its start screen column, kept inside [curX, xR]
	sta hsNxtX
	sec
	sbc hsCurX
	bmi hsUseR
	lda hsNxtX
	sec
	sbc hsXR
	beq hsXok
	bmi hsXok
hsUseR:
	lda hsXR
	sta hsNxtX
hsXok:
	ldy hsCurI
hsEdgeLd:
	lda slotEdge,y
	sta hsG
hsOtherLd:
	lda slotOther,y
	sta hsThat
	cmp #$ff
	jeq hsWallEdge
; a portal
	ldy hsG
	lda edgeTex,y
	bpl hsPush	; (the type is 8 or more: a door)
	tya	; a door
	jsr _automap_sawEdge
	ldy hsG
	lda doorStatus,y
	and #$0f
	beq hsPush	; open: the sector behind it is seen through the span
	jsr hsAtCenter	; closed: it is a wall (the item at the centre of the view, if it covers it)
	bcc hsDoor1
	lda #$01
	sta _typeAtCenterOfView
	lda hsG
	sta _itemAtCenterOfView
hsDoor1:
	jsr hsDrawWall
	lda hsNxtX
	sta hsCurX
hsPush:
	lda hsCurX	; the sector behind, seen through [curX, nextX), if anything of the span is left
	sec
	sbc hsNxtX
	jpl hsAdv
!ifopt WINDOWS=1
	ldy hsG
	lda edgeTex,y
	and #$f0
	cmp #$20
	jeq hsWindow	; a window (WINDOWS=0: a plain portal, to bisect a glitch)
!endif
	ldy hsTop	; push while the top is below 10: the new top (top is -1 .. 10) is below 11
	iny
	cpy #11
	bcs hsOvf
	sty hsTop
	lda hsThat
	sta _spanStackSec,y
	lda hsCurX
	sta _spanStackL,y
	lda hsNxtX
	sta _spanStackR,y
	jmp hsAdv
hsOvf:
	lda hsThat
	sta _print2DigitNumToScreen_args
	ldx #$04
	lda #$c8
	jsr _print2DigitNumToScreen
	jmp hsAdv
; ---------------------------------------------------------------
; the far edge of the window: the windowsill S is a rectangle, so the far edge's vertices are the face's plus the side vector s (S's, in the map): in the camera's space plus T = 2 (s_x cos - s_y sin, s_x sin + s_y cos), the same
; sums modulo 2^16 as transforming them. They go in the slots 8 and 9 of the transformed vertices, with their depth class and screen column (hwProj). Carry set: the far edge is in front and meets the face's span; wnQl, wnQr are the
; columns (signed) of both and wnB the sector beyond; the height of the far edge in every column of them (the first and the others by the wall's own setup, in a mode that only finds the heights) is in wnFarH.
; ---------------------------------------------------------------
hwFarSetup:
	ldx hsThat
	lda secNumVerts,x
	cmp #$04
	jne hwf_no
	clc
	lda secBaseLo,x
	adc #<slotEdge
	sta ptr1
	lda secBaseHi,x
	adc #>slotEdge
	sta ptr1+1
	ldy #$00
hwf_f:
	lda (ptr1),y
	cmp hsG
	beq hwf_fd
	iny
	cpy #$04
	bne hwf_f
	jmp hwf_no
hwf_fd:
	sty wnF
	clc
	lda secBaseLo,x
	adc #<slotVert
	sta ptr2
	lda secBaseHi,x
	adc #>slotVert
	sta ptr2+1
	clc
	lda secBaseLo,x
	adc #<slotOther
	sta ptr3
	lda secBaseHi,x
	adc #>slotOther
	sta ptr3+1
	lda wnF
	clc
	adc #$02
	and #$03
	tay	; the far edge's slot
	lda (ptr3),y
	sta wnB
	cmp #$ff
	jeq hwf_no
	lda (ptr2),y	; its first vertex
	tax
	lda wnF
	clc
	adc #$01
	and #$03
	tay
	lda (ptr2),y	; the vertex the side starts at: the face's (A's) current one
	tay
	sec
	lda vertX,x
	sbc vertX,y
	sta hwSx
	sec
	lda vertY,x
	sbc vertY,y
	sta hwSy
	lda cosa
	jsr _fastMultiplySetup8x8
	lda hwSx
	jsr _fastMultiply8x8
	sta hwT1
	stx hwT1+1	; sx cos
	lda hwSy
	jsr _fastMultiply8x8
	sta hwT2
	stx hwT2+1	; sy cos
	lda sina
	jsr _fastMultiplySetup8x8
	lda hwSx
	jsr _fastMultiply8x8
	sta hwT3
	stx hwT3+1	; sx sin
	lda hwSy
	jsr _fastMultiply8x8	; sy sin
	sta hwTx
	stx hwTx+1
	sec	; tx = 2 (sx cos - sy sin)
	lda hwT1
	sbc hwTx
	sta hwTx
	lda hwT1+1
	sbc hwTx+1
	asl hwTx
	rol
	sta hwTx+1
	clc	; ty = 2 (sx sin + sy cos)
	lda hwT3
	adc hwT2
	sta hwTy
	lda hwT3+1
	adc hwT2+1
	asl hwTy
	rol
	sta hwTy+1
	ldx hsCurI
	clc
	lda xfvertXlo,x
	adc hwTx
	sta xfvertXlo+8
	lda xfvertXhi,x
	adc hwTx+1
	sta xfvertXhi+8
	clc
	lda xfvertYlo,x
	adc hwTy
	sta xfvertYlo+8
	lda xfvertYhi,x
	adc hwTy+1
	sta xfvertYhi+8
	ldx hsNxtI
	clc
	lda xfvertXlo,x
	adc hwTx
	sta xfvertXlo+9
	lda xfvertXhi,x
	adc hwTx+1
	sta xfvertXhi+9
	clc
	lda xfvertYlo,x
	adc hwTy
	sta xfvertYlo+9
	lda xfvertYhi,x
	adc hwTy+1
	sta xfvertYhi+9
	ldy #$08
	jsr hwProj
	ldy #$09
	jsr hwProj
	lda xfvertCls+8
	ora xfvertCls+9
	jeq hwf_no	; both behind the camera
	lda xfvertScreenX+8
	sta wnSl
	lda xfvertScreenX+9
	sta wnSr
	lda wnSl	; Ql = max(sl, curX), Qr = min(sr, nextX): the differences are within +-104
	sec
	sbc hsCurX
	bpl hwf_l1
	lda hsCurX
	jmp hwf_l2
hwf_l1:
	lda wnSl
hwf_l2:
	sta wnQl
	lda wnSr
	sec
	sbc hsNxtX
	bmi hwf_r1
	lda hsNxtX
	jmp hwf_r2
hwf_r1:
	lda wnSr
hwf_r2:
	sta wnQr
	lda wnQl
	sec
	sbc wnQr
	jpl hwf_no	; empty
	lda hsCurI	; the far edge's heights: found by the wall's own setup on the far edge (slots 8 -> 9) over [Ql, Qr) (hwFarLoop)
	sta wnSv
	lda hsNxtI
	sta wnSv+1
	lda hsCurX
	sta wnSv+2
	lda hsNxtX
	sta wnSv+3
	lda #$08
	sta hsCurI
	lda #$09
	sta hsNxtI
	lda wnQl
	sta hsCurX
	lda wnQr
	sta hsNxtX
	lda #$01
	sta dwFarOnly
	jsr hsDrawWall
	lda #$00
	sta dwFarOnly
	lda wnSv
	sta hsCurI
	lda wnSv+1
	sta hsNxtI
	lda wnSv+2
	sta hsCurX
	lda wnSv+3
	sta hsNxtX
	sec
	rts
hwf_no:
	clc
	rts

; the depth class and the screen column of the transformed vertex in the slot Y (what _transformSectorToScreenSpace does for a vertex)
hwProj:
	lda xfvertYhi,y
	bmi hwj_behind
	bne hwj_front
	lda xfvertYlo,y
	bne hwj_front
	lda #$01
	bne hwj_cls
hwj_behind:
	lda #$00
hwj_cls:
	sta xfvertCls,y
	lda xfvertXhi,y
	bpl hwj_xpos
	lda #$c0
	bmi hwj_set
hwj_xpos:
	lda #$3f
hwj_set:
	sta xfvertScreenX,y
	rts
hwj_front:
	lda #$02
	sta xfvertCls,y
	sty vertexCounter
	lda xfvertXlo,y
	ora xfvertXhi,y
	beq hwj_zero
	lda xfvertYlo,y
	ldx xfvertYhi,y
	jsr log2
	sec
	sbc #$52	; K = 40 (as the transform)
	sta tsLq
	txa
	sbc #0
	clc
	adc #(8-5)
	sta tsEq
	ldy vertexCounter
	lda xfvertXhi,y
	sta tsSg
	lda xfvertXlo,y
	ldx tsSg
	bpl hwj_pos
	eor #$ff
	clc
	adc #$01
	tay
	txa
	eor #$ff
	adc #$00
	tax
	tya
hwj_pos:
	jsr log2
	sec
	sbc tsLq
	tay
	txa
	sbc tsEq
	tax
	clc
	adc #$02
	bpl hwj_clamp
	tya
	jsr exp2
	ldy tsSg
	bpl hwj_s2
	eor #$ff	; the floor
hwj_s2:
	ldy vertexCounter
	sta xfvertScreenX,y
	rts
hwj_clamp:
	ldy tsSg
	bmi hwj_cn
	lda #$3f
	bne hwj_s2
hwj_cn:
	lda #$c0
	bne hwj_s2
hwj_zero:
	lda #$00
	beq hwj_s2

; the far edge's heights, in hsDrawWall's mode dwFarOnly: the height line is set at the column dwC (hwLinwInit), then one 24-bit step a column to dwCR; a column with a height is seen through (wnT0, wnT1), and its pair's rows of the far opening are kept (wnKfP)
hwFarLoop:
	ldx dwC
hwfl_l:
	cpx dwCR
	jcs hwfl_r
	lda hwW+2
	beq hwfl_t	; (no height: not seen through)
	cpx wnT0	; a column seen through: T0 and T1, and the larger of the far opening's rows of its pair
	bcs hwfl_a
	stx wnT0
hwfl_a:
	inx
	cpx wnT1
	bcc hwfl_b
	stx wnT1
hwfl_b:
	dex
	lda hwW+2
	clc
	adc #$03
	ror
	lsr	; (height + 3) >> 2: the carry of the add is the top bit
	sta wnKf
	txa
	lsr
	tay
	lda wnKf
	cpy wnKp
	bne hwfl_set
	cmp cqREa,y
	bcc hwfl_t
hwfl_set:
	sta cqREa,y
	sty wnKp
hwfl_t:
	lda hwDir
	bne hwfl_s
	clc
	lda hwW
	adc hwD
	sta hwW
	lda hwW+1
	adc hwD+1
	sta hwW+1
	lda hwW+2
	adc hwD+2
	sta hwW+2
	bcc hwfl_n
	lda #$ff
	sta hwW
	sta hwW+1
	sta hwW+2
	bne hwfl_n
hwfl_s:
	sec
	lda hwW
	sbc hwD
	sta hwW
	lda hwW+1
	sbc hwD+1
	sta hwW+1
	lda hwW+2
	sbc hwD+2
	sta hwW+2
	bcs hwfl_n
	lda #$00
	sta hwW
	sta hwW+1
	sta hwW+2
hwfl_n:
	inx
	jmp hwfl_l
hwfl_r:
	rts

; ---------------------------------------------------------------
; a window edge (a portal to the windowsill, edgeTex type 2: edgeTex & $f0 = $20) over the columns [curX, nextX). The far edge first (hwFarSetup: the columns the sector beyond is seen through, T0 .. T1, and per pair of columns the rows of the far opening, in cqREa).
; The face outside T0 .. T1 is a wall of the window texture (dwWin), taking its columns. T0 .. T1 stay empty for the sector beyond, which is pushed with them; the window goes into the queue of the transparent objects (after the objects behind it, which are
; queued later) with its edge and columns, and hsWinDraw draws the face over them: the wall setup again (dwLayer 2), each column into its pair. Too many windows or objects queued: a plain wall.
; ---------------------------------------------------------------
hsWindow:
	lda hsG
	jsr _automap_sawEdge
	lda wnOff
	jne hwn_plain
	lda wnN
	cmp #$04
	jcs hwn_plain
	lda _numTransparent
	cmp #TRANSQ
	jcs hwn_plain
	lda #$01
	sta wnAny
	lda #$ff
	sta wnT0
	sta wnKp
	lda #$00
	sta wnT1
	lda #$01	; the first sweep tests for the window's pairs (cqREa)
	sta cqWin
	jsr hwFarSetup
	lda hsCurX	; the face is a wall of the window texture over the columns nothing is seen through ([curX, T0) and [T1, nextX): the whole span if none)
	sta wnL0
	lda hsNxtX
	sta wnL0+1
	lda #$01
	sta dwWin
	lda wnT0
	cmp wnT1
	jcs hwn_all
	sec
	sbc #BV_HW
	sta hsNxtX
	jsr hsDrawWall
	lda wnT1
	sec
	sbc #BV_HW
	sta hsCurX
	lda wnL0+1
	sta hsNxtX
	jsr hsDrawWall
	lda #$00
	sta dwWin
	lda wnT0	; the columns seen through are the sector beyond's (it takes them); the face over them is drawn by the pass, when the queue reaches the window: its edge's vertices and the columns are kept
	sec
	sbc #BV_HW
	sta hsCurX
	lda wnT1
	sec
	sbc #BV_HW
	sta hsNxtX
	ldx wnN
	lda wnT0
	sta wnXa,x
	lda wnT1
	sta wnXb,x
	txa
	pha
	ldx wnB
	jsr hsSkyOf
	asl
	ora hsSkyF
	sta hwSkyE
	pla
	tax
	lda hwSkyE
	sta wnSk,x
	beq hwSk0
	lda #$01
	sta cqSkyOn
hwSk0:
	ldy hsG
	tya
	sta wnG,x
	ldy hsCurI
	lda xfvertXlo,y
	sta wnV0,x
	lda xfvertXhi,y
	sta wnV1,x
	lda xfvertYlo,y
	sta wnV2,x
	lda xfvertYhi,y
	sta wnV3,x
	ldy hsNxtI
	lda xfvertYlo,y
	sta wnV4,x
	lda xfvertYhi,y
	sta wnV5,x
	sec
	lda xfvertXlo,y
	ldy hsCurI
	sbc xfvertXlo,y
	sta wnV6,x
	ldy hsNxtI
	lda xfvertXhi,y
	ldy hsCurI
	sbc xfvertXhi,y
	sta wnV7,x
	sec
	ldy hsNxtI
	lda xfvertYlo,y
	ldy hsCurI
	sbc xfvertYlo,y
	sta wnV8,x
	ldy hsNxtI
	lda xfvertYhi,y
	ldy hsCurI
	sbc xfvertYhi,y
	sta wnV9,x
	ldy _numTransparent
	txa
	ora #$80
	sta _transO,y
	inc _numTransparent
	inc wnN
	jmp hwn_rs
hwn_all:
	jsr hsDrawWall
	lda #$00
	sta dwWin
hwn_rs:
	lda wnL0
	sta hsCurX
	lda wnL0+1
	sta hsNxtX
hwn_rd:
	lda wnT0
	cmp wnT1
	jcs hwn_done
	ldy hsTop	; the sector beyond the windowsill, seen through [T0, T1)
	iny
	cpy #$0b
	jcs hwn_done
	sty hsTop
	lda wnB
	sta _spanStackSec,y
	lda wnT0
	sec
	sbc #BV_HW
	sta _spanStackL,y
	lda wnT1
	sec
	sbc #BV_HW
	sta _spanStackR,y
hwn_done:
	jmp hsAdv
hwn_plain:
	jsr hsDrawWall
	jmp hsAdv

; ---------------------------------------------------------------
; the window with the index A, when the queue reaches it (after the objects behind it): the wall's own setup on the face's edge again (dwLayer 2: the same columns, the same line, the texture of the face, a window texture with a black
; middle half), which gives each column's height and texture pointer as it does for a wall; the column goes into its pair (hwStoreD) and a pair is drawn when the next one starts (hwdFlush). A column takes the face where the face is at
; least as tall as what cqH holds (the far content is lower; a nearer wall or object is taller and keeps its column); the other column of the pair is loaded from the ordinary arrays (hwdLoad). The rows are one call of the pair from the
; row where the first sweep stopped (cqREa) to 19 (cqoGo: bank 1, an rts over the first byte of the row after the last): the face texture is black across its middle half, so the rows between the far view's end and the face's own pixels
; come out black, and a pair of the face alone (cqREa 0) is written whole. A boundary pair (one column the window's, one not: cqREa 20, the first sweep drew it whole) starts at the smaller of the face's opening rows (kn: the face
; columns' h >> 2) and the far opening's (kf). cqH is not changed.
; ---------------------------------------------------------------
hsWinDraw:
	tax
	lda wnSk,x
	sta wnSkC
	lda wnG,x
	sta hsG
	lda wnV0,x
	sta dwX1
	lda wnV1,x
	sta dwX1+1
	lda wnV2,x
	sta dwY1
	lda wnV3,x
	sta dwY1+1
	lda wnV4,x
	sta dwY2
	lda wnV5,x
	sta dwY2+1
	lda wnV6,x
	sta dwDx
	lda wnV7,x
	sta dwDx+1
	lda wnV8,x
	sta dwDy
	lda wnV9,x
	sta dwDy+1
	lda wnXa,x
	sec
	sbc #BV_HW
	sta hsCurX
	lda wnXb,x
	sec
	sbc #BV_HW
	sta hsNxtX
	ldy hsG	; the colour of the face: the page of the edge's texture
	lda edgeTex,y
	and #$0f
	tax
	lda hwAppTex,x
	tax
	lda cqTexPage,x
	lsr
	lsr
	tax
	lda cqPgCol,x
	sta wnFc
	lda #$ff
	sta wnP
	lda #$02
	sta dwLayer
	sta dwWin
	jsr hsDrawWall
	lda #$00
	sta dwLayer
	sta dwWin
; the pair under way (the last) is drawn: its face columns are in cqH1, cqTCA, cqH2, cqTCB (wnML, wnMR 1), the other from the arrays
hwdFlush:
	lda wnP
	bmi hwdf_r
	lda cqBack	; the pair's cell in the buffer being drawn, its colour the face's
	clc
	adc wnP
	sta cqCOL
	tay
	lda wnFc
	cmp #$09
	bcc hwd_c3
	sta $d800,y
hwd_c3:
	ldy wnP	; the first row: the smaller of where the first sweep stopped (the far opening's rows) and the face's opening rows (kn: the face columns' h >> 2)
	lda cqREa,y
	sta wnKn
	lda wnML
	beq hwd_n1
	lda cqH1
	lsr
	lsr
	cmp wnKn
	bcs hwd_n1
	sta wnKn
hwd_n1:
	lda wnMR
	beq hwd_n2
	lda cqH2
	lsr
	lsr
	cmp wnKn
	bcs hwd_n2
	sta wnKn
hwd_n2:
	lda wnKn
	cmp #$14
	bcs hwdf_r
	tay
	lda #<cqoDummy	; the rows run from the outermost in: in at the first (cqDrawPair), out at the start of the row S - 1 (the rts over its first byte); S = 0: out at the loop's own rts (nothing to patch)
	ldx #>cqoDummy
	cpy #$00
	beq hwd_e
	lda cqRowAL,y
	ldx cqRowAH,y
hwd_e:
	sta cqoEnd
	stx cqoEnd+1
	lda #<cqDrawPair
	sta cqoEnt
	lda #>cqDrawPair
	sta cqoEnt+1
	jsr cqoGo
	lda wnSkC
	bne hwdSky
hwdf_r:
	rts

; the skybox over what the face pass wrote: the rows of a window pair above the face were written blank, the opening is black. wnSkC: bit 0 the near room (the sector the face is a wall of) has the skybox: the sky above the face, by the
; pair's own heights (cqH1, cqH2); bit 1 the room beyond has: the sky in the opening, from the far walls' tops (the heights of the arrays) up to the top of the opening, half the face's height (the face texture is black across its middle half).
; The sky routine of bank 1 (cqSkyPairGo) takes the heights in cqH1 cqH2, the limits in $fe $ff (0: none).
hwdSky:
	lda wnSkC
	lsr
	bcc hwdSkB
	lda #$00
	sta $fe
	sta $ff
	jsr hwdSkyGo
hwdSkB:
	lda wnSkC
	and #$02
	beq hwdSkE
	lda cqH1
	lsr
	bne hwdSk1
	lda #$01
hwdSk1:
	sta $fe
	lda cqH2
	lsr
	bne hwdSk2
	lda #$01
hwdSk2:
	sta $ff
	lda cqCOL
	sec
	sbc cqBack
	asl
	tax
	lda cqH,x
	sta cqH1
	lda cqH+1,x
	sta cqH2
hwdSkyGo:
	lda #<cqSkyPairGo
	sta cqoEnt
	lda #>cqSkyPairGo
	sta cqoEnt+1
	lda #<cqoDummy
	ldx #>cqoDummy
	sta cqoEnd
	stx cqoEnd+1
	jmp cqoGo
hwdSkE:
	rts

; X = a column: the sky mark of hsDrawWall is taken back (the bit of the column in its pair's cqREa set again)
hsUnmark:
	txa
	lsr
	tay
	lda cqREa,y
	bcs hsUmR
	cmp #$fc
	bcc hsUmX
	ora #$02
	sta cqREa,y
hsUmX:
	rts
hsUmR:
	cmp #$fc
	bcc hsUmX
	ora #$01
	sta cqREa,y
	rts

; X = a sector: A = 1 if its colour scheme has the skybox (2 or 3), else 0
hsSkyOf:
	lda secColor,x
	sec
	sbc #$02
	cmp #$02
	bcs hsSk0
	lda #$01
	rts
hsSk0:
	lda #$00
	rts

; a wall (or a switch: a lit one is drawn as the texture 5, and hsDrawWall notes its columns for the pass over the cells)
hsWallEdge:
	ldy hsG
	lda edgeTex,y
	and #$c0
	cmp #$40
	bne hsWall1
	jsr hsAtCenter
	bcc hsWall1
	lda #$03
	sta _typeAtCenterOfView
	lda hsG
	sta _itemAtCenterOfView
hsWall1:
	lda hsG
	jsr _automap_sawEdge
	jsr hsDrawWall
; a wall whose first column's ray misses it (denom <= 0) drew nothing: that column is the next edge's (a column of a corridor's far wall stayed empty between two walls). At most 8 in a row.
	lda _dwHole
	beq hsNoHole
	lda hsSkyF
	beq hsHole1
	ldx hwHoleC
	jsr hsUnmark	; (the column was marked for this wall, and is not drawn by it: the next edge's)
hsHole1:
	inc _dwHoleCnt
	lda _dwHoleCnt
	cmp #$08
	bcc hsAdv2
hsNoHole:
	lda #$00
	sta _dwHoleCnt
hsAdv:
	lda hsNxtX
	sta hsCurX
hsAdv2:
	lda hsNxtI
	sta hsCurI
	jmp hsWalk

; The appearance (the low nibble of edgeTex) of a wall: the texture, and how its column is found (the fit: 0 from the wall's length, 1 from t only, 2 fixed: the jamb texture 7, its column = the appearance & 3).
; 0-6 the textures 0-6 (2 the techwall, 5 the switch, 6 the door: fit 1), 7 the switch when it is lit (the texture 5 again; its cells are made white: cqLitL / cqLitR, _cq_present), 8-11 the jamb columns 0-3, 12-15 not used yet (the texture 0)
hwAppTex:
	!byte 0, 1, 2, 3, 4, 5, 6, 5, 7, 7, 7, 7, 0, 0, 0, 0
hwAppFit:
	!byte 0, 0, 1, 0, 0, 1, 1, 1, 2, 2, 2, 2, 0, 0, 0, 0

; ---------------------------------------------------------------
; the screen column of the vertex in the slot Y, which is BEHIND the camera (y' < 0), as if it were as far in front: -K x' / |y'| (its projection through the eye), clamped the way tsFront does (mapAsm.asm: the log
; difference, exp2 of it, $c0 / $3f for the far ends): A = the column. For an edge from a vertex in front to one behind the camera the edge crosses the camera plane at the side of x' / y' of the two, which is not the
; side of the vertex's own x': the edge faces the eye (runs to the right) if the behind vertex, mirrored, is left of the front one (and the other way for an edge from behind to the front). Clobbers X, Y.
; ---------------------------------------------------------------
hsMirror:
	sty hmY
	lda xfvertXlo,y
	ora xfvertXhi,y
	bne hm_nz
	rts	; x' = 0: the column 0 (A = 0)
hm_nz:
	sec
	lda #$00
	sbc xfvertYlo,y
	pha
	lda #$00
	sbc xfvertYhi,y
	tax
	pla
	jsr log2	; log2 |y'|
	sec
	sbc #$52	; K = 40 = 32 * 1.25
	sta hmLq
	txa
	sbc #$00
	clc
	adc #(8-5)
	sta hmEq
	ldy hmY
	lda xfvertXhi,y
	sta hmSg
	lda xfvertXlo,y
	ldx hmSg
	bpl hm_pos
	eor #$ff	; |x'|
	clc
	adc #$01
	tay
	txa
	eor #$ff
	adc #$00
	tax
	tya
hm_pos:
	jsr log2
	sec
	sbc hmLq
	tay
	txa
	sbc hmEq
	tax
	clc
	adc #$02
	bpl hm_clamp
	tya
	jsr exp2
	ldy hmSg
	bmi hm_set	; x' < 0: the mirror image is to the right: +m
	eor #$ff	; x' > 0: to the left: -m - 1 (the floor, as tsFront's)
hm_set:
	rts
hm_clamp:
	ldy hmSg
	bmi hm_cn
	lda #$c0
	rts
hm_cn:
	lda #$3f
	rts

; ---------------------------------------------------------------
; carry set: the edge [curX, nextX) covers the eye's column (x = -1: curX <= -1, nextX > -1) and it is still empty
hsAtCenter:
	lda hsCurX
	bpl hsAcNo
	lda hsNxtX
	bmi hsAcNo
	lda cqH+BV_EYE
	bne hsAcNo
	sec
	rts
hsAcNo:
	clc
	rts

; ---------------------------------------------------------------
; void drawWall: the edge hsCurS (local vertices hsCurI -> hsNxtI) over the columns [hsCurX, hsNxtX). Per column the ray through the column meets the wall at t = numer / denom (both
; step by a constant a column), which gives the depth and the texture coordinate. The height is w = K / depth, a straight line across the wall (1/z is linear in the column): set at the
; first column with a depth, then one 24-bit add a column. The texture coordinate is exact every 4 columns and a straight line between.
; ---------------------------------------------------------------
hsDrawWall:
	ldy hsG
	lda edgeTex,y
	sta dwTex
	lda edgeLen,y
	sta dwLen
	lda dwLayer	; (the pass of a window has the edge's vertices saved)
	cmp #$02
	jeq hwVskip
	ldx hsCurI
	ldy hsNxtI
	lda xfvertXlo,x
	sta dwX1
	lda xfvertXhi,x
	sta dwX1+1
	lda xfvertYlo,x
	sta dwY1
	lda xfvertYhi,x
	sta dwY1+1
	sec
	lda xfvertXlo,y
	sbc dwX1
	sta dwDx
	lda xfvertXhi,y
	sbc dwX1+1
	sta dwDx+1
	sec
	lda xfvertYlo,y
	sta dwY2
	sbc dwY1
	sta dwDy
	lda xfvertYhi,y
	sta dwY2+1
	sbc dwY1+1
	sta dwDy+1
hwVskip:
; the texture: the appearance gives the texture and the fit (a jamb's column is fixed: the appearance & 3, the others' comes from the wall's length (fit 0) or t (fit 1))
	lda dwTex
	and #$0f
	tay
	and #$03
	sta dwJamb
	lda hwAppTex,y
	sta dwTexIdx
	lda hwAppFit,y
hwFit:
	sta dwFit
	bne hwFiM
	lda dwLen	; fit 0: U = (t >> 1) * len, the multiplier set up with len once a wall (nothing else in the wall uses the 8x8 one)
	jsr _fastMultiplySetup8x8
hwFiM:
	ldy dwTexIdx
	lda dwWin
	beq hwFiP
	ldy #CQ_WINTEX	; the face of a window: its texture, the wall's with the middle half black
hwFiP:
	lda cqTexPage,y
	sta dwPage
; the columns, +40: not the ones an object or a nearer wall already holds, at either end
	lda hsCurX
	clc
	adc #BV_HW
	sta dwCL
	lda hsNxtX
	clc
	adc #BV_HW
	sta dwCR
	lda dwLayer	; (the pass of a window: the columns the walk found)
	cmp #$02
	beq hwTrimDone
hwTrimL:
	lda dwCL
	cmp dwCR
	beq hwTrimR
	ldx dwCL
	lda cqH,x
	beq hwTrimR
	inc dwCL
	bne hwTrimL
hwTrimR:
	lda dwCL
	cmp dwCR
	beq hwTrimDone
	ldx dwCR
	dex
	lda cqH,x
	beq hwTrimDone
	stx dwCR
	bne hwTrimR
hwTrimDone:
	lda dwTex	; a lit switch (appearance 7): its columns [dwCL, dwCR) are noted for _cq_present, which makes the cells of their pairs white
	and #$0f
	cmp #$07
	bne hwNoLit
	lda dwCL
	cmp dwCR
	beq hwNoLit
	cmp cqLitL
	bcs hwLitR
	sta cqLitL
hwLitR:
	lda dwCR
	cmp cqLitR
	bcc hwNoLit
	sta cqLitR
hwNoLit:
	lda dwLayer	; a wall of a sector with the skybox (not a window's face pass, not the heights of a far opening): the pairs of its columns are marked, cqREa $fe, for the sky routine of bank 1 (generators/sky.mjs) that
	ora dwFarOnly	; draws the sky above the walls of the marked pairs; the pairs of a window (cqREa under 21) are left as they are: the face pass does the sky there (hwdSky)
	bne hwNoSky
	lda hsSkyF
	beq hwNoSky
	lda #$01
	sta wnAny	; (the next frame's _drawSpans puts $ff back in cqREa)
	sta cqSkyOn
	ldx dwCL
	stx hwHoleC	; (the first column: if the wall draws nothing there, a hole, hsWallEdge takes the mark back)
hwSkyL:
	cpx dwCR
	bcs hwNoSky
	lda cqH,x	; only the columns this wall is going to draw: nothing has them yet (a nearer wall's, an object's are not)
	bne hwSkyN
	txa
	lsr	; the pair; carry: the right column
	tay
	bcs hwSkyR
	lda cqREa,y	; a bit of the byte a column, cleared: the left $fd, the right $fe (under $fc: a window's pair)
	cmp #$fc
	bcc hwSkyN
	and #$fd
	sta cqREa,y
	jmp hwSkyN
hwSkyR:
	lda cqREa,y
	cmp #$fc
	bcc hwSkyN
	and #$fe
	sta cqREa,y
hwSkyN:
	inx
	bne hwSkyL
hwNoSky:
	lda #$00
	sta _dwHole
	sta hwOk
	sta dwFast
	lda dwCL
	sta dwC
hwLoop:
	lda dwC
	cmp dwCR
	beq hwRet
	cmp dwCL
	beq hwFirst
; a later column: the ray's numbers step; when denom is not above 0 the ray is parallel to the wall or past its vanishing point: the end (hwVanish)
	sec
	lda dwDen
	sbc dwDst
	sta dwDen
	lda dwDen+1
	sbc dwDst+1
	sta dwDen+1
	bmi hwLpv
	ora dwDen
	bne hwLpn
hwLpv:
	jsr hwVanish
	jmp hwLpx
hwLpn:
	clc
	lda dwNum
	adc dwNst
	sta dwNum
	lda dwNum+1
	adc dwNst+1
	sta dwNum+1
hwLpx:
	ldx dwC	; no line yet: an empty column starts it (the pass of a window: any column: the far content holds them)
	lda dwLayer
	cmp #$02
	beq hwLpi
	lda cqH,x
	bne hwNext
hwLpi:
	jmp hwInit
hwNext:
	inc dwC
	jmp hwLoop
hwRet:
	rts
; the first column: the ray's numbers from the wall's vector: the ray through the centre of the column c (the eye is behind the column 39), m = (c - 39) / 40; in 1/64 of the units: denom = 5 dx / 8 - (dy * M >> 8) << 2,
; numer = (y1 * M >> 8) << 2 - 5 x1 / 8 (M = c - 39), the steps dy >> 6 and y1 >> 6
hwFirst:
	sec
	sbc #BV_EYE
	jsr _fastMultiplySetup16x8
	lda dwDy
	ldx dwDy+1
	jsr _fastMultiply16x8
	sta dwT0
	stx dwT0+1
	asl dwT0
	rol dwT0+1
	asl dwT0
	rol dwT0+1
	lda dwDx
	ldx dwDx+1
	jsr hwT58
	sec
	sbc dwT0
	sta dwDen
	txa
	sbc dwT0+1
	sta dwDen+1
	jmi hwHole
	ora dwDen
	jeq hwHole
	lda dwY1
	ldx dwY1+1
	jsr _fastMultiply16x8
	sta dwT0
	stx dwT0+1
	asl dwT0
	rol dwT0+1
	asl dwT0
	rol dwT0+1
	lda dwX1
	ldx dwX1+1
	jsr hwT58
	sta hwT1
	stx hwT1+1
	sec
	lda dwT0
	sbc hwT1
	sta dwNum
	lda dwT0+1
	sbc hwT1+1
	sta dwNum+1
	lda dwDy
	sta dwT0
	lda dwDy+1
	sta dwT0+1
	ldy #$06
hwSh1:
	lda dwT0+1
	cmp #$80
	ror dwT0+1
	ror dwT0
	dey
	bne hwSh1
	lda dwT0
	sta dwDst
	lda dwT0+1
	sta dwDst+1
	lda dwY1
	sta dwT0
	lda dwY1+1
	sta dwT0+1
	ldy #$06
hwSh2:
	lda dwT0+1
	cmp #$80
	ror dwT0+1
	ror dwT0
	dey
	bne hwSh2
	lda dwT0
	sta dwNst
	lda dwT0+1
	sta dwNst+1
	asl dwT0	; (dwT0 is Nst here) 4 * Nst
	rol dwT0+1
	asl dwT0
	rol dwT0+1
	lda dwT0
	sta dwNst4
	lda dwT0+1
	sta dwNst4+1
	lda dwDst
	asl
	sta dwDst4
	lda dwDst+1
	rol
	asl dwDst4
	rol
	sta dwDst4+1
	jmp hwInit
hwHole:
	lda #$01
	sta _dwHole
	rts
; A/X = 5/8 of the signed 16-bit A/X (40 / 64): (v >> 1) + (v >> 3). Clobbers hwT1, hwT3
hwT58:
	sta hwT3
	stx hwT3+1
	lda hwT3+1
	cmp #$80
	ror
	sta hwT1+1
	lda hwT3
	ror
	sta hwT1
	lda hwT1
	sta hwT3
	lda hwT1+1
	sta hwT3+1
	ldy #$02
hwT58l:
	lda hwT3+1
	cmp #$80
	ror hwT3+1
	ror hwT3
	dey
	bne hwT58l
	clc
	lda hwT1
	adc hwT3
	pha
	lda hwT1+1
	adc hwT3+1
	tax
	pla
	rts
; a column of the span whose ray is parallel to the wall or past its vanishing point (denom not above 0): the wall's line is seen end on, the far end is the last of the span's columns that the ray arithmetic
; reaches (the screen column of the far vertex is rounded, the ray's centre is one column right of the column's), so the column is the end: numer $7fff, denom 1: t = 255, numer >= denom. Clobbers A.
hwVanish:
	lda #$01
	sta dwDen
	lda #$00
	sta dwDen+1
	lda #$ff
	sta dwNum
	lda #$7f
	sta dwNum+1
	rts

; the column has no line yet and is empty: t = numer / denom (0 if numer is not above 0, at most 255), the depth there curY = (dy * (t >> 1) >> 8) << 1 + y1; none: nothing drawn
hwInit:
	lda dwNum+1
	bmi hwTz
	ora dwNum
	bne hwTnz
hwTz:
	lda #$00
	tax
	beq hwTt
hwTnz:
	lda dwNum
	ldx dwNum+1
	sta _div88_args
	stx _div88_args+1
	lda dwDen
	ldx dwDen+1
	jsr _div88
hwTt:
	cpx #$00
	beq hwT8
	lda #$ff
hwT8:
	sta dwT
	lsr
	jsr _fastMultiplySetup16x8
	lda dwDy
	ldx dwDy+1
	jsr _fastMultiply16x8
	sta dwT0
	stx dwT0+1
	asl dwT0
	rol dwT0+1
	clc
	lda dwT0
	adc dwY1
	sta dwCurY
	lda dwT0+1
	adc dwY1+1
	sta dwCurY+1
	ora dwCurY
	jeq hwNext	; depth 0: this column is skipped
	jsr hwLinwInit
	lda dwFarOnly
	jne hwFarLoop	; (the far edge of a window: only the heights)
	jsr hwTexInit
; draw the column, then the rest of the wall with the line stepping
	jsr hwDrawSlow
	inc dwC
; ---- the steady state: the line is set ----
hwLine:
	lda dwC
	cmp dwCR
	bne hwLg
hwLRet:
	rts
hwLg:
	lda dwFast
	jeq hwL0
	cmp #$01
	jeq hwLsync
	lda dwLayer	; (the pass of a window has its own block: the columns go into their pairs)
	jne hwLblkD
; dwFast = 4: a block. Its columns' rays are inside the wall (the anchor four columns on is, and the line's numbers are linear), so no ray numbers and no tests. The first three are drawn right here, unrolled, the column in X
; (the block has an anchor, so the wall is not a jamb, the texture coordinate steps, and dwCnt and dwEx are what hwTexNext left: the count is set at the fourth); the fourth gets the anchor's numbers and goes the usual way
	ldx dwC
	cpx dwCR
	jeq hwFx
	lda hwDir
	bne hwFs1
	clc
	lda hwW
	adc hwD
	sta hwW
	lda hwW+1
	adc hwD+1
	sta hwW+1
	lda hwW+2
	adc hwD+2
	sta hwW+2
	bcc hwFh1
	lda #$ff
	sta hwW
	sta hwW+1
	sta hwW+2
	bne hwFh1
hwFs1:
	sec
	lda hwW
	sbc hwD
	sta hwW
	lda hwW+1
	sbc hwD+1
	sta hwW+1
	lda hwW+2
	sbc hwD+2
	sta hwW+2
	bcs hwFh1
	lda #$00
	sta hwW
	sta hwW+1
	sta hwW+2
hwFh1:
	clc
	lda dwU
	adc dwdU
	sta dwU
	lda dwU+1
	adc dwdU+1
	sta dwU+1
	lda cqH,x
	bne hwFn1	; an object or a nearer wall holds it: stepped, not drawn
	lda dwU+1	; texI = (U >> 5) & 15
	lsr
	lda dwU
	ror
	lsr
	lsr
	lsr
	lsr
	and #$0f
	tay
	lda hwW+2	; the column: its height, taken, and the pointer to its texture column
	sta cqH,x
	lda cqColHi,y
	ora dwPage	; (the pages are 1K: their numbers are multiples of 4, the column's offset is 0 .. 3)
	sta cqPHI,x
	lda cqColLo,y
	sta cqPLO,x
hwFn1:
	inx
	cpx dwCR
	jeq hwFx
	lda hwDir
	bne hwFs2
	clc
	lda hwW
	adc hwD
	sta hwW
	lda hwW+1
	adc hwD+1
	sta hwW+1
	lda hwW+2
	adc hwD+2
	sta hwW+2
	bcc hwFh2
	lda #$ff
	sta hwW
	sta hwW+1
	sta hwW+2
	bne hwFh2
hwFs2:
	sec
	lda hwW
	sbc hwD
	sta hwW
	lda hwW+1
	sbc hwD+1
	sta hwW+1
	lda hwW+2
	sbc hwD+2
	sta hwW+2
	bcs hwFh2
	lda #$00
	sta hwW
	sta hwW+1
	sta hwW+2
hwFh2:
	clc
	lda dwU
	adc dwdU
	sta dwU
	lda dwU+1
	adc dwdU+1
	sta dwU+1
	lda cqH,x
	bne hwFn2	; an object or a nearer wall holds it: stepped, not drawn
	lda dwU+1	; texI = (U >> 5) & 15
	lsr
	lda dwU
	ror
	lsr
	lsr
	lsr
	lsr
	and #$0f
	tay
	lda hwW+2	; the column: its height, taken, and the pointer to its texture column
	sta cqH,x
	lda cqColHi,y
	ora dwPage	; (the pages are 1K: their numbers are multiples of 4, the column's offset is 0 .. 3)
	sta cqPHI,x
	lda cqColLo,y
	sta cqPLO,x
hwFn2:
	inx
	cpx dwCR
	jeq hwFx
	lda hwDir
	bne hwFs3
	clc
	lda hwW
	adc hwD
	sta hwW
	lda hwW+1
	adc hwD+1
	sta hwW+1
	lda hwW+2
	adc hwD+2
	sta hwW+2
	bcc hwFh3
	lda #$ff
	sta hwW
	sta hwW+1
	sta hwW+2
	bne hwFh3
hwFs3:
	sec
	lda hwW
	sbc hwD
	sta hwW
	lda hwW+1
	sbc hwD+1
	sta hwW+1
	lda hwW+2
	sbc hwD+2
	sta hwW+2
	bcs hwFh3
	lda #$00
	sta hwW
	sta hwW+1
	sta hwW+2
hwFh3:
	clc
	lda dwU
	adc dwdU
	sta dwU
	lda dwU+1
	adc dwdU+1
	sta dwU+1
	lda cqH,x
	bne hwFn3	; an object or a nearer wall holds it: stepped, not drawn
	lda dwU+1	; texI = (U >> 5) & 15
	lsr
	lda dwU
	ror
	lsr
	lsr
	lsr
	lsr
	and #$0f
	tay
	lda hwW+2	; the column: its height, taken, and the pointer to its texture column
	sta cqH,x
	lda cqColHi,y
	ora dwPage	; (the pages are 1K: their numbers are multiples of 4, the column's offset is 0 .. 3)
	sta cqPHI,x
	lda cqColLo,y
	sta cqPLO,x
hwFn3:
	inx
	stx dwC
	lda #$01
	sta dwFast
	jmp hwLine
hwFx:
	stx dwC	; the wall ends inside the block
	rts
; dwFast = 4 in the pass of a window: the block's first three columns as above (the height and the texture coordinate step, no ray numbers), each into its pair (hwStoreD); the fourth is the anchor's, hwLsync's
hwLblkD:
	lda #$03
	sta wnC
hwLbD_c:
	ldx dwC
	cpx dwCR
	jeq hwFx
	lda hwDir
	bne hwLbD_s
	clc
	lda hwW
	adc hwD
	sta hwW
	lda hwW+1
	adc hwD+1
	sta hwW+1
	lda hwW+2
	adc hwD+2
	sta hwW+2
	bcc hwLbD_h
	lda #$ff
	sta hwW
	sta hwW+1
	sta hwW+2
	bne hwLbD_h
hwLbD_s:
	sec
	lda hwW
	sbc hwD
	sta hwW
	lda hwW+1
	sbc hwD+1
	sta hwW+1
	lda hwW+2
	sbc hwD+2
	sta hwW+2
	bcs hwLbD_h
	lda #$00
	sta hwW
	sta hwW+1
	sta hwW+2
hwLbD_h:
	clc
	lda dwU
	adc dwdU
	sta dwU
	lda dwU+1
	adc dwdU+1
	sta dwU+1
	lsr	; texI = (U >> 5) & 15
	lda dwU
	ror
	lsr
	lsr
	lsr
	lsr
	and #$0f
	tay
	jsr hwStoreL
	inc dwC
	dec wnC
	jne hwLbD_c
	lda #$01
	sta dwFast
	jmp hwLine
hwLsync:
; the fourth column of the block, the anchor's: its numbers are dwTn, dwTd (still: nothing in the block touches them), its texture coordinate is the anchor's exact U (the old path did the step of U and threw it away,
; tested the flags, and went through hwTexCol, which sets U to dwUb and makes the next anchor); the height steps as in the others
	lda #$00
	sta dwFast
	lda dwTn
	sta dwNum
	lda dwTn+1
	sta dwNum+1
	lda dwTd
	sta dwDen
	lda dwTd+1
	sta dwDen+1
	lda hwDir
	bne hwSs_sub
	clc
	lda hwW
	adc hwD
	sta hwW
	lda hwW+1
	adc hwD+1
	sta hwW+1
	lda hwW+2
	adc hwD+2
	sta hwW+2
	bcc hwSs_h
	lda #$ff
	sta hwW
	sta hwW+1
	sta hwW+2
	bne hwSs_h
hwSs_sub:
	sec
	lda hwW
	sbc hwD
	sta hwW
	lda hwW+1
	sbc hwD+1
	sta hwW+1
	lda hwW+2
	sbc hwD+2
	sta hwW+2
	bcs hwSs_h
	lda #$00
	sta hwW
	sta hwW+1
	sta hwW+2
hwSs_h:
	ldx dwC
	lda cqH,x
	beq hwSs_c
	lda dwLayer	; (the pass of a window: the store decides)
	cmp #$02
	bne hwSs_skip
hwSs_c:
	; an object or a nearer wall holds it: not drawn, and the anchor is not made now (the next column that is drawn makes it: dwCnt 4)
	lda dwUb
	sta dwU
	lda dwUb+1
	sta dwU+1
	jsr hwTexNext
	lda dwEx
	beq hwSs_ok
	jsr hwTexUcur
hwSs_ok:
	lda dwU+1	; texI = (U >> 5) & 15
	lsr
	lda dwU
	ror
	lsr
	lsr
	lsr
	lsr
	and #$0f
	tay
	ldx dwC
	jmp hwLStore
hwSs_skip:
	lda #$04
	sta dwCnt
	jmp hwLineNext
hwL0:
	sec
	lda dwDen
	sbc dwDst
	sta dwDen
	lda dwDen+1
	sbc dwDst+1
	sta dwDen+1
	bmi hwLv
	ora dwDen
	bne hwLn
hwLv:
	jsr hwVanish
	jmp hwLc
hwLn:
	clc
	lda dwNum
	adc dwNst
	sta dwNum
	lda dwNum+1
	adc dwNst+1
	sta dwNum+1
hwLc:
; past the wall's far end (numer >= denom): the height stays that of the end vertex, the texture coordinate holds
	sec
	lda dwNum
	sbc dwDen
	lda dwNum+1
	sbc dwDen+1
	bvc hwL1
	eor #$80
hwL1:
	bpl hwBeyond
hwLStep:
	lda hwDir
	bne hwSub
	clc
	lda hwW
	adc hwD
	sta hwW
	lda hwW+1
	adc hwD+1
	sta hwW+1
	lda hwW+2
	adc hwD+2
	sta hwW+2
	bcc hwStepped
	lda #$ff
	sta hwW
	sta hwW+1
	sta hwW+2
	bne hwStepped
hwSub:
	sec
	lda hwW
	sbc hwD
	sta hwW
	lda hwW+1
	sbc hwD+1
	sta hwW+1
	lda hwW+2
	sbc hwD+2
	sta hwW+2
	bcs hwStepped
	lda #$00
	sta hwW
	sta hwW+1
	sta hwW+2
hwStepped:
	inc dwCnt	; the texture coordinate steps with the line
	lda dwEx
	bne hwFilled
	clc
	lda dwU
	adc dwdU
	sta dwU
	lda dwU+1
	adc dwdU+1
	sta dwU+1
	jmp hwFilled
hwBeyond:
	lda hwWeOk
	bne hwBy_we
	jsr hwWeCalc
hwBy_we:
	lda hwWe
	sta hwW
	lda hwWe+1
	sta hwW+1
	lda hwWe+2
	sta hwW+2
; A column past the wall's far end (its ray meets the line beyond the end: the far vertex's column is rounded, the numbers are not). It belongs to the wall's span like any other, with the values clamped to
; the end (the end height, the exact last texture column).
	ldx dwC
	lda cqH,x
	beq hwBy_c
	lda dwLayer	; (the pass of a window draws it over what holds it, where the face is taller)
	cmp #$02
	bne hwBy_next	; an object or a nearer wall holds it
hwBy_c:
	lda dwFit
	cmp #$02
	beq hwBy_jamb
	jsr hwTexCol
	and #$0f
	tay
	ldx dwC
	jmp hwBy_st
hwBy_jamb:
	ldy dwJamb
hwBy_st:
	lda dwLayer
	beq hwBy_n
	jsr hwStoreL
	jmp hwLineNext
hwBy_n:
	lda hwW+2
	sta cqH,x
	lda cqColHi,y
	ora dwPage
	sta cqPHI,x
	lda cqColLo,y
	sta cqPLO,x
hwBy_next:
	jmp hwLineNext
hwFilled:
	ldx dwC	; an object or a nearer wall holds it: stepped, not drawn
	lda cqH,x
	beq hwFd_c
	lda dwLayer	; (the pass of a window: the store decides)
	cmp #$02
	bne hwLineNext
hwFd_c:
	lda dwFit
	cmp #$02
	beq hwLJamb
	lda dwEx
	bne hwLSlow
	lda dwCnt
	cmp #$04
	bcs hwLSlow
	lda dwU+1	; texI = (U >> 5) & 15
	lsr
	lda dwU
	ror
	lsr
	lsr
	lsr
	lsr
	and #$0f
	tay
	jmp hwLStore
hwLSlow:
	jsr hwTexCol
	and #$0f
	tay
	ldx dwC
	jmp hwLStore
hwLJamb:
	ldy dwJamb
hwLStore:
	lda dwLayer
	beq hwLS_n
	jsr hwStoreL
	jmp hwLineNext
hwLS_n:
	lda hwW+2	; the column: its height, taken, and the pointer to its texture column (drawColumn)
	sta cqH,x
	lda cqColHi,y
	ora dwPage
	sta cqPHI,x
	lda cqColLo,y
	sta cqPLO,x
hwLineNext:
	inc dwC
	jmp hwLine

; draw the current column (X, Y not kept): texI by the slow path
hwDrawSlow:
	lda dwFit
	cmp #$02
	bne hwDs1
	ldy dwJamb
	jmp hwDs2
hwDs1:
	jsr hwTexCol
	and #$0f
	tay
hwDs2:
	ldx dwC
	lda dwLayer
	bne hwStoreL
	lda hwW+2
	sta cqH,x
	lda cqColHi,y
	ora dwPage
	sta cqPHI,x
	lda cqColLo,y
	sta cqPLO,x
	rts
; the column X = dwC (its texture column Y, its height hwW+2) of the face of a window seen through (dwLayer 2)
hwStoreL:
; the pass: the column X = dwC, its texture column Y, into its pair (cqH1, cqTCA or cqH2, cqTCB: wnML, wnMR say which are the face's) if the face is at least as tall as what holds the column. The pair under way is drawn when another starts.
	lda hwW+2
	beq hwSd_r
	cmp cqH,x
	bcc hwSd_r
	sta wnHt
	sty wnYt
	txa
	lsr
	cmp wnP
	beq hwSd_in
	pha
	jsr hwdFlush
	pla
	sta wnP
	asl	; both columns from the arrays, none of the face's yet
	tax
	lda cqH,x
	sta cqH1
	lda cqPLO,x
	sta cqTCA
	lda cqPHI,x
	sta cqTCA+1
	lda cqH+1,x
	sta cqH2
	lda cqPLO+1,x
	sta cqTCB
	lda cqPHI+1,x
	sta cqTCB+1
	lda #$00
	sta wnML
	sta wnMR
hwSd_in:
	ldy wnYt
	lda dwC
	lsr
	bcs hwSd_o
	lda wnHt
	sta cqH1
	lda cqColLo,y
	sta cqTCA
	lda cqColHi,y
	ora dwPage
	sta cqTCA+1
	lda #$01
	sta wnML
	rts
hwSd_o:
	lda wnHt
	sta cqH2
	lda cqColLo,y
	sta cqTCB
	lda cqColHi,y
	ora dwPage
	sta cqTCB+1
	lda #$01
	sta wnMR
hwSd_r:
	rts

; ---------------------------------------------------------------
; the height line. 1/z is linear in the screen column, so h = K / curY is a straight line across a wall: hwW at this column, hwD per column. The line's slope follows from the column's own
; numbers, w = K / curY and den (the ray's denominator, which steps by dstep a column and is proportional to w):    dw = -w * dstep / den
; two logs and an exp, once a wall; the columns after it are one 24-bit add.
; ---------------------------------------------------------------

; (256 + exp2tab[A]) << X as 24 bits in hwR (X signed; saturates past 15, 0 below -24). With the 8.8 log's offset this is 2^(v+8) for v = X:A
_exp2_24:
	tay
	lda exp2tab,y
	sta hwR
	lda #$01
	sta hwR+1
	lda #$00
	sta hwR+2
	cpx #$00
	bmi hwE_right
	beq hwE_done
	cpx #$10
	bcs hwE_sat
	cpx #$08
	bcc hwE_left
	lda hwR+1	; 8 or more: a byte at once, then the rest by bits
	sta hwR+2
	lda hwR
	sta hwR+1
	lda #$00
	sta hwR
	txa
	sec
	sbc #$08
	tax
	beq hwE_done
hwE_left:
	asl hwR
	rol hwR+1
	rol hwR+2
	dex
	bne hwE_left
hwE_done:
	rts
hwE_sat:
	lda #$ff
	sta hwR
	sta hwR+1
	sta hwR+2
	rts
hwE_right:
	cpx #(256-24)
	bcc hwE_zero
hwE_rl:
	lsr hwR+2
	ror hwR+1
	ror hwR
	inx
	bne hwE_rl
	rts
hwE_zero:
	lda #$00
	sta hwR
	sta hwR+1
	sta hwR+2
	rts

; the height at the far end of the wall (y2 = y1 + dy), what the columns past it get: hwWe
hwWeCalc:
	lda dwY2+1
	bmi hwLi_noend
	ora dwY2
	beq hwLi_noend
	lda dwY2
	ldx dwY2+1
	jsr log2
	sta hwV
	stx hwV+1
	sec
	lda #$52
	sbc hwV
	sta hwV
	lda #$0f	; v = C - log, C = 15.32 = $0f52: h = 40960 / y (a wall at the plane is 4 times the view's height)
	sbc hwV+1
	tax
	lda hwV
	jsr _exp2_24
	lda hwR
	sta hwWe
	lda hwR+1
	sta hwWe+1
	lda hwR+2
	sta hwWe+2
	jmp hwWe_set
hwLi_noend:
	lda #$00
	sta hwWe
	sta hwWe+1
	sta hwWe+2
hwWe_set:
	lda #$01
	sta hwWeOk
	rts
; set the line at this column: curY > 0, den, dstep
hwLinwInit:
	lda #$00
	sta hwWeOk	; (the end height is made when a column needs it)
hwLi_cur:
	lda dwCurY
	ldx dwCurY+1
	jsr log2	; log2(curY) - 8, as 8.8
	sta hwV
	stx hwV+1
	sec
	lda #$52
	sbc hwV
	sta hwV
	lda #$0f
	sbc hwV+1
	sta hwV+1
	tax
	lda hwV
	jsr _exp2_24
	lda hwR
	sta hwW
	lda hwR+1
	sta hwW+1
	lda hwR+2
	sta hwW+2
; the step: v + log2|dstep| - log2(den)
	lda #$00
	sta hwDir
	sta hwD
	sta hwD+1
	sta hwD+2
	lda dwDst
	ora dwDst+1
	beq hwLi_flat
	lda dwDst+1
	bmi hwLi_neg
	inc hwDir	; den falls with dstep > 0, and so does the height
	lda dwDst
	ldx dwDst+1
	jmp hwLi_mag
hwLi_neg:
	sec
	lda #$00
	sbc dwDst
	pha
	lda #$00
	sbc dwDst+1
	tax
	pla
hwLi_mag:
	jsr log2
	clc
	adc hwV
	sta hwV
	txa
	adc hwV+1
	sta hwV+1
	lda dwDen
	ldx dwDen+1
	jsr log2
	sta hwR
	stx hwR+1
	sec
	lda hwV
	sbc hwR
	pha
	lda hwV+1
	sbc hwR+1
	tax
	pla
	jsr _exp2_24
	lda hwR
	sta hwD
	lda hwR+1
	sta hwD+1
	lda hwR+2
	sta hwD+2
hwLi_flat:
	lda #$01
	sta hwOk
	rts

; ---------------------------------------------------------------
; the texture coordinate from anchors. (n, d) = numer and denom of a column; t = n / d, U = (t >> 1) * len for fit 0 (the original's texI = (U >> 5) & 15) or 2 t for fit 1 (texI = t >> 4)
; ---------------------------------------------------------------
; hwTexU: dwTn, dwTd -> A/X = U, carry clear; carry set when dwTd <= 0 (past the wall's far end)
hwTexU:
	lda dwTd+1
	bmi hwTu_bad
	ora dwTd
	beq hwTu_bad
	lda dwTn+1
	bmi hwTu_z
	ora dwTn
	bne hwTu_nz
hwTu_z:
	lda #$00	; numer <= 0: t = 0 (div88 would never return for 0)
	tax
	beq hwTu_t
hwTu_nz:
	lda dwTd	; _div88(numer, denom) = exp2(log2(numer) - log2(denom)), without the argument cells
	ldx dwTd+1
	jsr log2
	sta tmp+2
	stx tmp+3
	lda dwTn
	ldx dwTn+1
	jsr log2
	sec
	sbc tmp+2
	tay
	txa
	sbc tmp+3
	tax
	tya
	jsr exp2
	cpx #$00
	beq hwTu_t
	lda #$ff	; t > 255: 255
hwTu_t:
	ldx dwFit
	bne hwTu_fit1
	lsr
	jsr _fastMultiply8x8
	clc
	rts
hwTu_fit1:
	asl
	ldx #$00
	bcc hwTu_f1
	inx
hwTu_f1:
	clc
	rts
hwTu_bad:
	sec
	rts

; U at the current column, exactly: -> dwU
hwTexUcur:
	lda dwNum
	sta dwTn
	lda dwNum+1
	sta dwTn+1
	lda dwDen
	sta dwTd
	lda dwDen+1
	sta dwTd+1
	jsr hwTexU
	sta dwU
	stx dwU+1
	rts

; the next anchor, 4 columns on: U there exactly, and the step per column to it
hwTexNext:
	ldx #$00
	clc
	lda dwNst4
	adc dwNum
	sta dwTn
	lda dwNst4+1
	adc dwNum+1
	sta dwTn+1
	bvc hwTnw1
	inx
hwTnw1:
	sec
	lda dwDen
	sbc dwDst4
	sta dwTd
	lda dwDen+1
	sbc dwDst4+1
	sta dwTd+1
	bvc hwTnw2
	inx
hwTnw2:
	sec
	lda dwTn
	sbc dwTd
	lda dwTn+1
	sbc dwTd+1
	bvc hwTn_c
	eor #$80
hwTn_c:
	jpl hwTn_bad	; numer >= denom: the anchor is past the wall's far end (t >= 1). Not a clamped U (255: a line too flat, so the columns of the end came out a texture column short, and the columns beyond held that): exact U in every column
	stx dwWrap
	jsr hwTexU
	jcs hwTn_bad
	sta dwUb
	stx dwUb+1
	sec	; dU = (Ub - U) >> 2, arithmetic
	sbc dwU
	sta dwdU
	txa
	sbc dwU+1
	cmp #$80
	ror
	ror dwdU
	cmp #$80
	ror
	ror dwdU
	sta dwdU+1
	lda #$00
	sta dwEx
	sta dwCnt
; the next four columns are inside the wall when the numbers are linear between here and the anchor and neither end is beyond it or past it: the anchor is not beyond (checked above), the base is not (numer <
; denom), the denoms are positive, and neither sum wrapped (then no partial sum did: the numbers of the four columns are in between, in exact arithmetic)
	sta dwFast
	lda dwWrap
	bne hwFa_no
	sec
	lda dwNum
	sbc dwDen
	lda dwNum+1
	sbc dwDen+1
	bvc hwFa1
	eor #$80
hwFa1:
	bpl hwFa_no	; the base column is beyond: the exact stepping
	lda #$04
	sta dwFast
hwFa_no:
	rts
hwTn_bad:
	lda #$01
	sta dwEx
	lda #$00
	sta dwCnt
	sta dwFast
	rts

; the first column of a wall with a line: U from the t just computed (dwT, at most 255), then the first anchor
hwTexInit:
	lda dwFit
	cmp #$02
	beq hwTi_done
	lda dwT
	jsr hwTu_t
	sta dwU
	stx dwU+1
	jmp hwTexNext
hwTi_done:
	rts

; A = (U >> 5) of the current column (the caller keeps the low 4 bits)
hwTexCol:
	lda dwEx
	bne hwTc_ex
	lda dwCnt
	cmp #$04
	bcc hwTc_ok
	bne hwTc_far
	lda dwUb	; the anchor reached: its exact U
	sta dwU
	lda dwUb+1
	sta dwU+1
	jmp hwTc_nx
hwTc_far:
	jsr hwTexUcur	; columns went by unseen: start from the exact U here
hwTc_nx:
	jsr hwTexNext
	lda dwEx
	beq hwTc_ok
hwTc_ex:
	jsr hwTexUcur
hwTc_ok:
	lda dwU+1
	lsr
	lda dwU
	ror
	lsr
	lsr
	lsr
	lsr
	rts
!endif

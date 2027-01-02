; mapAsm  (translated from mapAsm.s by ca65tr.mjs)
; exports: _preTransformSectors _transformSectorToScreenSpace _getTransformedX _getTransformedY _getScreenX _getNumVerts _getVertexX _getVertexY _getNumSectors _getVertexIndex _getEdgeIndex _getEdgeLen _getOtherSector getOtherSector _getNextEdge _getEdgeTexture _setEdgeTexture _resetDoorClosedAmounts _isEdgeDoor _isEdgeSwitch _switchLit _switchesDark _isDoorClosed _basicOpenDoor _basicCloseDoor getEdgeIndex getSectorVertexXY _getNumObjects _getObjectSector _getObjectX _getObjectY _getObjectType vertX edgeTex secVerts numVerts _setObjectX _setObjectY _setObjectSector _setObjectType _getPlayerSpawnX _getPlayerSpawnY _getPlayerSpawnAngle _getPlayerSpawnSector _addObjectsToSectors _addObjectToSector _removeObjectFromSector _getFirstObjectInSector _getNextObjectInSector _getNumEnemies _getNumItems _getNumSecrets _getParTime _resetSectorsVisited _setSectorVisited _getNumVisitedSecrets _playerOverlapsEdge clampIntToChar
; imports: sp _getCurSector _getPlayerX _getPlayerY vertexCount vertexCounter vertexCounterPP x_L x_R outsideSector xToTransform yToTransform cosa sina cameraX cameraY PRODUCT edgeIndex sectorIndex numberOfVerts

; edgeTex of an edge = type * 16 + appearance. Types: 0 wall, 1 portal, 2 window (half wall), 4-7 switch (0 end the level, 1 opens the next edge's door, 2 removes it, 3 opens the door of the edge before), 8-15 door (the type - 8: 0 use, 1-3 red/green/blue key, 4 shot, 5 a switch opens it, 6 one way).
; Appearances: 0-6 the textures, 7 the lit switch, 8-11 the jamb columns 0-3, 12-15 not used yet
EDGE_APP_SWITCH = 5
EDGE_APP_LIT = 7

; sector/vertex functions

; sector/edge functions

; object functions

; ---- begin include e1m1.s

!segment MAPDATA
; sector data
secVerts:
	!byte 3, 0, 1, 2, 0, 0, 0, 0, 0, 4, 5, 1, 7, 6, 0, 0
	!byte 11, 12, 7, 6, 5, 51, 13, 0, 15, 16, 17, 18, 12, 11, 13, 14
	!byte 19, 20, 16, 15, 0, 0, 0, 0, 9, 21, 22, 23, 10, 0, 0, 0
	!byte 23, 22, 24, 27, 28, 31, 32, 34, 31, 28, 29, 30, 0, 0, 0, 0
	!byte 27, 24, 25, 26, 0, 0, 0, 0, 35, 26, 25, 33, 36, 0, 0, 0
	!byte 34, 32, 35, 36, 70, 69, 68, 0, 36, 33, 44, 37, 0, 0, 0, 0
	!byte 37, 44, 39, 38, 0, 0, 0, 0, 40, 38, 39, 43, 42, 41, 0, 0
	!byte 78, 43, 75, 83, 82, 81, 0, 0, 80, 79, 78, 81, 0, 0, 0, 0
	!byte 64, 63, 41, 42, 45, 46, 0, 0, 86, 65, 63, 64, 47, 46, 45, 44
	!byte 86, 66, 67, 65, 29, 0, 0, 0, 88, 48, 46, 45, 47, 89, 49, 50
	!byte 53, 51, 50, 49, 56, 54, 58, 57, 53, 52, 87, 51, 0, 0, 0, 0
	!byte 87, 52, 48, 88, 0, 0, 0, 0, 90, 55, 54, 56, 32, 0, 0, 0
	!byte 89, 47, 55, 90, 0, 0, 0, 0, 61, 62, 57, 58, 59, 60, 0, 0
	!byte 73, 76, 85, 74, 27, 78, 0, 0, 43, 39, 73, 74, 75, 110, 0, 0
	!byte 83, 85, 76, 77, 84, 82, 0, 0, 6, 7, 8, 9, 10, 5, 4, 81
	!byte 68, 69, 70, 71, 72, 67, 66, 0
	!fill 264, 0

secEdges:
	!byte 3, 0, 1, 2, 0, 0, 0, 0, 4, 5, 6, 0, 76, 6, 0, 0
	!byte 13, 14, 8, 12, 77, 61, 51, 0, 18, 19, 20, 21, 13, 15, 16, 17
	!byte 23, 24, 18, 22, 0, 0, 0, 0, 25, 105, 26, 106, 11, 0, 0, 0
	!byte 26, 27, 31, 32, 36, 42, 40, 39, 36, 33, 34, 35, 0, 0, 0, 0
	!byte 31, 28, 29, 30, 0, 0, 0, 0, 37, 29, 38, 119, 44, 0, 0, 0
	!byte 40, 41, 44, 43, 82, 83, 89, 0, 119, 107, 51, 108, 0, 0, 0, 0
	!byte 51, 50, 46, 45, 0, 0, 0, 0, 104, 46, 80, 49, 48, 47, 0, 0
	!byte 92, 83, 91, 120, 86, 90, 0, 0, 88, 89, 90, 87, 0, 0, 0, 0
	!byte 97, 70, 48, 52, 53, 71, 0, 0, 100, 72, 97, 99, 41, 40, 39, 38
	!byte 98, 73, 74, 100, 21, 0, 0, 0, 110, 55, 53, 54, 112, 117, 56, 103
	!byte 60, 61, 56, 118, 58, 62, 63, 64, 59, 111, 101, 60, 0, 0, 0, 0
	!byte 111, 109, 110, 102, 0, 0, 0, 0, 114, 57, 58, 116, 94, 0, 0, 0
	!byte 112, 113, 114, 115, 0, 0, 0, 0, 68, 69, 63, 65, 66, 67, 0, 0
	!byte 84, 121, 85, 122, 101, 102, 0, 0, 80, 81, 122, 82, 83, 152, 0, 0
	!byte 95, 121, 96, 93, 94, 120, 0, 0, 8, 9, 10, 11, 124, 5, 7, 119
	!byte 123, 76, 77, 78, 79, 73, 75, 0
	!fill 264, 0

; summary data (8 bytes)
numVerts:
	!byte 91
numEdges:
	!byte 125
mapAsm__numSectors:
	!byte 31
numObj:
	!byte 35
playerSpawnX:
	!byte -17
playerSpawnY:
	!byte -11
playerSpawnAngle:
	!byte 0
playerSpawnSector:
	!byte 0
numEnemies:
	!byte 14
numItems:
	!byte 8
numSecrets:
	!byte 2
parTime:
	!byte 30
secretSectors:
	!byte 28, 30
	!fill 6, 0

; sector info
secNumVerts:
	!byte 4, 4, 4, 8, 4, 5, 8, 4, 4, 5, 4, 4, 4, 6, 6, 4
	!byte 6, 4, 4, 8, 8, 4, 4, 4, 4, 6, 4, 5, 6, 7, 7
	!fill 33, 0

; the colour scheme of each sector (0-2: the global colours of the view, asm/charhalf.asm cqSchemes)
secColor:
	!fill 64, 0

; object data
objXhi:
	!byte -19, -19, -11, -11, -46, -46, -14, -60, -50, 51, 40, -56, 6, 16, 23, 28
	!byte 46, 40, 7, 38, 34, 47, 42, 38, 58, 59, 42, 31, 47, 36, 16, 25
	!byte -50, 7, 7
	!fill 13, 0

objYhi:
	!byte 0, 7, 7, 0, 0, 7, 11, 3, 7, -8, -48, 3, 19, 27, 28, -14
	!byte -18, -34, 3, 11, -33, -33, -5, 0, -7, 0, -51, -29, 2, -4, 25, 1
	!byte 0, 7, -1
	!fill 13, 0

objType:
	!byte 13, 13, 13, 13, 13, 13, 12, 5, 0, 1, 1, 0, 0, 0, 0, 0
	!byte 0, 0, 6, 0, 12, 12, 1, 0, 7, 8, 8, 1, 15, 15, 8, 7
	!byte 17, 15, 15
	!fill 13, 0

objSec:
	!byte 29, 29, 29, 29, 3, 3, 29, 4, 3, 14, 25, 4, 6, 7, 9, 17
	!byte 15, 19, 30, 12, 22, 24, 13, 13, 28, 28, 25, 22, 27, 13, 7, 30
	!byte 3, 30, 30
	!fill 13, 0

; vertex data
vertX:
	!byte -20, -14, -14, -20, -28, -6, -28, -28, -28, -12, -6, -37, -37, -39, -48, -55
	!byte -55, -48, -39, -63, -63, -9, 4, 4, 4, 26, 20, 14, 14, 18, 18, 14
	!byte 14, 26, 4, 20, 26, 33, 37, 43, 33, 38, 43, 49, 37, 43, 38, 45
	!byte 36, 45, 36, 34, 28, 28, 53, 53, 47, 37, 42, 44, 44, 35, 35, 38
	!byte 38, 20, 15, 20, -3, -3, 23, 30, 30, 48, 51, 52, 56, 61, 49, 45
	!byte 45, 49, 56, 56, 61, 56, 15, 34, 36, 45, 47
	!fill 69, 0

vertY:
	!byte -10, -10, -13, -13, -6, -6, -1, 8, 13, 13, 13, 1, 6, -3, -3, 0
	!byte 7, 10, 10, 0, 7, 25, 29, 23, 37, 37, 32, 32, 30, 30, 23, 23
	!byte 21, 22, 16, 21, 16, 14, 8, 8, -6, -9, -9, -7, 20, -21, -21, -25
	!byte -25, -38, -38, -38, -25, -44, -44, -25, -38, -44, -44, -48, -53, -53, -48, -12
	!byte -17, -12, -7, -7, -7, 13, 13, 6, -7, 7, 2, -5, 13, 11, -14, -14
	!byte -20, -20, -17, -11, -15, 6, -17, -36, -36, -36, -36
	!fill 69, 0

; edge data (edgeTex = type * 16 + appearance)
edgeTex:
	!byte 16, 0, 6, 0, 0, 16, 0, 0, 16, 0, 0, 16, 0, 16, 0, 0
	!byte 0, 0, 16, 0, 0, 0, 0, 0, 0, 0, 134, 3, 3, 16, 2, 16
	!byte 2, 2, 0, 2, 16, 2, 3, 3, 16, 2, 2, 3, 16, 1, 16, 1
	!byte 16, 1, 1, 16, 1, 134, 0, 0, 16, 4, 16, 4, 18, 0, 4, 134
	!byte 4, 0, 0, 0, 69, 0, 1, 1, 1, 16, 1, 0, 0, 0, 0, 0
	!byte 16, 0, 1, 16, 1, 1, 1, 0, 0, 0, 16, 0, 1, 1, 1, 1
	!byte 1, 128, 1, 1, 16, 0, 0, 0, 0, 0, 0, 0, 0, 4, 20, 16
	!byte 20, 4, 16, 0, 0, 0, 0, 80, 209, 80, 209, 0, 0
	!fill 115, 0

edgeSec1:
	!byte 0, -1, -1, -1, -1, 1, -1, -1, 2, -1, -1, 5, -1, 2, -1, -1
	!byte -1, -1, 3, -1, -1, -1, -1, -1, -1, -1, 5, -1, -1, 8, -1, 6
	!byte -1, -1, -1, -1, 6, -1, -1, -1, 6, -1, -1, -1, 9, -1, 12, -1
	!byte 13, -1, -1, 11, -1, 16, -1, -1, 19, -1, 20, -1, 20, -1, -1, 20
	!byte -1, -1, -1, -1, -1, -1, -1, -1, -1, 18, -1, -1, -1, -1, -1, -1
	!byte 13, -1, -1, 14, -1, -1, -1, -1, -1, -1, 14, -1, -1, -1, -1, -1
	!byte -1, 16, -1, -1, 17, -1, -1, -1, -1, -1, -1, -1, -1, -1, 19, 21
	!byte 19, -1, 23, -1, -1, -1, -1, 9, 14, 26, 26, -1, -1
	!fill 115, 0

edgeSec2:
	!byte 1, -1, -1, -1, -1, 29, -1, -1, 29, -1, -1, 29, -1, 3, -1, -1
	!byte -1, -1, 4, -1, -1, -1, -1, -1, -1, -1, 6, -1, -1, 9, -1, 8
	!byte -1, -1, -1, -1, 7, -1, -1, -1, 10, -1, -1, -1, 10, -1, 13, -1
	!byte 16, -1, -1, 12, -1, 19, -1, -1, 20, -1, 23, -1, 21, -1, -1, 25
	!byte -1, -1, -1, -1, -1, -1, -1, -1, -1, 30, -1, -1, -1, -1, -1, -1
	!byte 27, -1, -1, 27, -1, -1, -1, -1, -1, -1, 15, -1, -1, -1, -1, -1
	!byte -1, 17, -1, -1, 18, -1, -1, -1, -1, -1, -1, -1, -1, -1, 22, 22
	!byte 24, -1, 24, -1, -1, -1, -1, 11, 28, 28, 27, -1, -1
	!fill 115, 0

edgeLen:
	!byte 6, 3, 6, 3, 9, 22, 9, 5, 9, 5, 16, 6, 10, 5, 10, 5
	!byte 9, 8, 7, 8, 9, 5, 8, 7, 8, 13, 6, 8, 22, 8, 6, 12
	!byte 2, 4, 7, 4, 7, 11, 15, 7, 12, 6, 2, 22, 8, 8, 6, 6
	!byte 5, 7, 14, 8, 12, 5, 5, 5, 9, 19, 9, 19, 9, 2, 11, 5
	!byte 9, 5, 5, 9, 5, 5, 3, 4, 18, 5, 5, 18, 26, 10, 13, 10
	!byte 17, 6, 8, 4, 10, 7, 8, 4, 6, 4, 6, 8, 7, 26, 6, 17
	!byte 6, 5, 10, 23, 8, 2, 2, 2, 15, 14, 15, 12, 8, 8, 11, 13
	!byte 11, 8, 13, 2, 2, 2, 2, 6, 6, 7, 6, 20, 19
	!fill 115, 0

; ---- end include

!segment CODE

;; TWF TODO : no need to waste this much space on door status
doorStatus:
	!fill 240, 0

objXlo:
	!fill 48, 0

objYlo:
	!fill 48, 0

!segment LOWCODE

; r/w parts (48 bytes)
xfvertXhi:
	!fill 10, 0	; (8 + the 2 of a window's far edge)
xfvertXlo:
	!fill 10, 0	; (8 + the 2 of a window's far edge)
xfvertYhi:
	!fill 10, 0	; (8 + the 2 of a window's far edge)
xfvertYlo:
	!fill 10, 0	; (8 + the 2 of a window's far edge)
xfvertScreenX:
	!fill 10, 0	; (8 + the 2 of a window's far edge)
xfvertCls:
	!fill 10, 0	; (8 + the 2 of a window's far edge)

NUMSEC = 64

clampIntToChar:	; .proc clampIntToChar
; x high, a low
	tay
	txa
	bpl clampIntToChar_sxpos
	cmp #$ff
	bne clampIntToChar_clampNegative
	tya
	cmp #$c0
	bcs clampIntToChar_clipdone
clampIntToChar_clampNegative:
	lda #$c0
	rts
clampIntToChar_sxpos:
	cmp #0
	bne clampIntToChar_clampPositive
	tya
	cmp #$3f
	bcc clampIntToChar_clipdone
clampIntToChar_clampPositive:
	lda #$3f
clampIntToChar_clipdone:
	rts
			; .endproc

secSlots:
; X - sectorIndex
; ptr1, ptr2, ptr3 = the sector's slots of slotVert, slotEdge, slotOther: (ptr1),y is the vertex / the edge (ptr2),y / the sector across (ptr3),y of its local number Y. A is clobbered, X and Y are kept.
; (The sectors' arrays are read directly: there are no getters, a call costs more than the loads it replaces.)
	lda secBaseLo,x
	clc
	adc #<slotVert
	sta ptr1
	lda secBaseHi,x
	adc #>slotVert
	sta ptr1+1
	lda ptr1
	clc
	adc #<(slotEdge - slotVert)
	sta ptr2
	lda ptr1+1
	adc #>(slotEdge - slotVert)
	sta ptr2+1
	lda ptr1
	clc
	adc #<(slotOther - slotVert)
	sta ptr3
	lda ptr1+1
	adc #>(slotOther - slotVert)
	sta ptr3+1
	rts

!ifopt HALFRES=1
!else

getSectorVertexXY:	; .proc getSectorVertexXY
; A - vertexIndex (of the sector)
; X - sectorIndex
	sta edgeIndex
	clc
	lda secBaseLo,x
	adc #<slotVert
	sta ptr1
	lda secBaseHi,x
	adc #>slotVert
	sta ptr1+1
	ldy edgeIndex
	lda (ptr1),y
	tay
	lax vertX,y
	lda vertY,y
	tay
	rts
			; .endproc

getVertexIndex:	; .proc getVertexIndex
; A - sectorIndex
; X - vertexIndex (of the sector); X is kept
	tay
	clc
	lda secBaseLo,y
	adc #<slotVert
	sta ptr1
	lda secBaseHi,y
	adc #>slotVert
	sta ptr1+1
	txa
	tay
	lda (ptr1),y
	rts
			; .endproc

_getVertexIndex:	; .proc _getVertexIndex
; params:
; A - vertexIndex
; TOS - sectorIndex	
	tax
	lda _getVertexIndex_args
	jsr getVertexIndex
	rts
			; .endproc

_getVertexX:	; .proc _getVertexX
; params:
; A - global vertexIndex
	tay
	lda vertX,y
	rts
			; .endproc

_getVertexY:	; .proc _getVertexY
; params:
; A - global vertexIndex
	tay
	lda vertY,y
	rts
			; .endproc

getEdgeIndex:	; .proc getEdgeIndex
; A - edge index (of the sector)
; X = sector index (kept)
	sta edgeIndex
	clc
	lda secBaseLo,x
	adc #<slotEdge
	sta ptr1
	lda secBaseHi,x
	adc #>slotEdge
	sta ptr1+1
	ldy edgeIndex
	lda (ptr1),y
	rts
			; .endproc

_getEdgeIndex:	; .proc _getEdgeIndex
; params:
; A - edgeIndex
; TOS - sectorIndex
	sta edgeIndex
	ldy _getEdgeIndex_args
	clc
	lda secBaseLo,y
	adc #<slotEdge
	sta ptr1
	lda secBaseHi,y
	adc #>slotEdge
	sta ptr1+1
	ldy edgeIndex
	lda (ptr1),y
	rts
			; .endproc

!endif

_setEdgeTexture:	; .proc _setEdgeTexture
; params:
; TOS - global edgeIndex
; A - texture
	tay
	ldx #0
	lax (sp,x)
	tya
	sta edgeTex,x
	jmp incsp1
			; .endproc

!ifopt HALFRES=1
!else

_getOtherSector:	; .proc _getOtherSector
; params:
; A - sector index
; TOS - global edgeIndex
	sta sectorIndex
	ldy _getOtherSector_args
	lda edgeSec1,y
	cmp #$ff
	beq _getOtherSector_end
	cmp sectorIndex
	bne _getOtherSector_end
	lda edgeSec2,y
_getOtherSector_end:
	rts
			; .endproc

getOtherSector:	; .proc getOtherSector
; params:
; A - global edgeIndex
; X - sectorIndex
	stx sectorIndex
	tax
	lda edgeSec1,x
	cmp #$ff
	beq getOtherSector_end
	cmp sectorIndex
	bne getOtherSector_end
	lda edgeSec2,x
getOtherSector_end:
	rts
			; .endproc

!endif

getNextEdge:	; .proc getNextEdge
; X - edgeIndex
; Y - sectorIndex
	lda secNumVerts,y
	sta numberOfVerts
	inx
	txa
	cmp numberOfVerts
	bne getNextEdge_done
	lda #0
getNextEdge_done:
	rts
			; .endproc

_getNextEdge:	; .proc _getNextEdge
; params:
; A - edgeIndex
; TOS - sectorIndex
	tax
	lda _getNextEdge_args
	tay
	jsr getNextEdge
_getNextEdge_done:
	rts
			; .endproc

!segment CODE
; ---------------------------------------------------------------
; The level file stores a sector's vertices and edges 8 bytes a sector (secVerts, secEdges: the sector's number * 8 + the local index). After the file is loaded _mapConvert makes them FLAT,
; struct-of-arrays, one entry per (sector, local edge) "slot", in sector order. The 9 levels have up to 258 slots (more than a byte), so an array is addressed by a patched operand
; (sector's first slot + local index in Y), not by a slot number in X:
;     slotVert [slot]  the global vertex the slot's edge starts at
;     slotEdge [slot]  the global edge
;     slotOther[slot]  the sector across the edge, $ff for a wall
;     secBaseLo/Hi[sector]  the sector's first slot (a word); its slots are base .. base + secNumVerts - 1, the next edge of the last is the first
; They are packed into the 1024 bytes of the two arrays they replace, 264 entries each (at most 258 are used): the walk reads one with one indexed load (lda slotEdge + base,y). The conversion is in place:
; a sector's n entries are moved down to follow the previous sector's (each pass reads ahead of where it writes).
; ---------------------------------------------------------------
slotVert = secVerts
slotEdge = secVerts + 264
slotOther = secVerts + 528
secBaseLo = secVerts + 792
secBaseHi = secVerts + 856

_mapConvert:
	lda #<secVerts
	sta ptr1
	lda #>secVerts
	sta ptr1+1
	lda #<slotVert
	sta ptr2
	lda #>slotVert
	sta ptr2+1
	jsr mapCompact
	lda #<secEdges
	sta ptr1
	lda #>secEdges
	sta ptr1+1
	lda #<slotEdge
	sta ptr2
	lda #>slotEdge
	sta ptr2+1
	jsr mapCompact
; the other sector of each slot's edge (getOtherSector: the edge's first sector, unless that is this one: the second), and each sector's first slot
	lda #<slotEdge
	sta ptr1
	lda #>slotEdge
	sta ptr1+1
	lda #<slotOther
	sta ptr2
	lda #>slotOther
	sta ptr2+1
	lda #0
	sta mapC_sl
	sta mapC_sh
	tax
mapC_s:
	cpx mapAsm__numSectors
	beq mapC_done
	lda mapC_sl
	sta secBaseLo,x
	lda mapC_sh
	sta secBaseHi,x
	stx mapC_sec
	lda secNumVerts,x
	beq mapC_n
	sta mapC_cnt
mapC_e:
	ldy #0
	lax (ptr1),y
	lda edgeSec1,x
	cmp #$ff
	beq mapC_st
	cmp mapC_sec
	bne mapC_st
	lda edgeSec2,x
mapC_st:
	sta (ptr2),y
	inc ptr1
	bne mapC_i1
	inc ptr1+1
mapC_i1:
	inc ptr2
	bne mapC_i2
	inc ptr2+1
mapC_i2:
	inc mapC_sl
	bne mapC_i3
	inc mapC_sh
mapC_i3:
	dec mapC_cnt
	bne mapC_e
mapC_n:
	ldx mapC_sec
	inx
	bne mapC_s
mapC_done:
	rts
mapC_sec:
	!byte 0
mapC_cnt:
	!byte 0
mapC_sl:
	!byte 0
mapC_sh:
	!byte 0

; ptr1 = the array's rows (8 bytes a sector, secNumVerts of them used), ptr2 = where they go: moved down to be contiguous
mapCompact:
	ldx #0
mapK_s:
	cpx mapAsm__numSectors
	beq mapK_done
	lda secNumVerts,x
	sta tmp1
	ldy #0
mapK_c:
	cpy tmp1
	bcs mapK_n
	lda (ptr1),y
	sta (ptr2),y
	iny
	bne mapK_c
mapK_n:
	lda ptr2
	clc
	adc tmp1
	sta ptr2
	bcc mapK_n2
	inc ptr2+1
mapK_n2:
	lda ptr1
	clc
	adc #8
	sta ptr1
	bcc mapK_nc
	inc ptr1+1
mapK_nc:
	inx
	bne mapK_s
mapK_done:
	rts

objectIndex:
	!byte 0

_setObjectX:	; .proc _setObjectX
; A,X - ObjectX
; TOS - object
	pha
	ldy _setObjectX_args
	pla
	sta objXlo,y
	txa
	sta objXhi,y
	rts
			; .endproc

_setObjectY:	; .proc _setObjectY
	pha
	ldy _setObjectY_args
	pla
	sta objYlo,y
	txa
	sta objYhi,y
	rts
			; .endproc

_setObjectType:	; .proc _setObjectType
; A - type
; TOS - object
	tay
	lax _setObjectType_args
	tya
	sta objType,x
	rts
			; .endproc

sectorFirstObj:
; one for each sector
	!fill 64, $ff

sectorNextObj:
; one for each object
	!fill 48, $ff

sectorPrevObj:
; one for each object
	!fill 48, $ff

addObjectToSector:	; .proc addObjectToSector
; x contains object index
; a contains sector index	
	cmp #$ff
	bne mapAsm_u1
	rts
mapAsm_u1:
; o->next = first->next
; o->prev = 0xff
; first->next->prev = o
; first = o
	tay	; A = sec, Y = sec, X = o
	lda sectorFirstObj,y	; A = next, Y = sec, X = o

	sta sectorNextObj,x	; o->next = next
	lda #$ff	; A = ff, Y = sec, X = o
	sta sectorPrevObj,x	; o->prev = ff
	stx objectIndex	; A = ff, Y = sec, X = o, tmp = o
	lax sectorFirstObj,y	; A = next, Y = sec, X = tmp = o
	bmi addObjectToSector_top_skip
	lda objectIndex	; A = o, Y = sec, X = next, tmp = o
	sta sectorPrevObj,x	; next->prev = o
addObjectToSector_top_skip:
	lda objectIndex	; A = o, Y = sec, X = next, tmp = o
	sta sectorFirstObj,y	; first = o
	tax	; A = o, X = o
	rts
			; .endproc

_addObjectsToSectors:	; .proc _addObjectsToSectors
; clear first objects
	ldx #(NUMSEC-1)
	lda #$ff
_addObjectsToSectors_top_clearLoop:
	sta sectorFirstObj,x
	dex
	bpl _addObjectsToSectors_top_clearLoop

; add obj
	ldx numObj
	dex
_addObjectsToSectors_top_loop:
	lda objSec,x
	jsr addObjectToSector
	dex
	bpl _addObjectsToSectors_top_loop
	rts
			; .endproc

_removeObjectFromSector:	; .proc _removeObjectFromSector
; A contains object index
;
; if (first == o) first = o->next
; o->next->prev = o->prev
; o->prev->next = o->next
; note that after the operation, the prev and next pointers are still valid for the sector: but not any more once the object is in no list (objSec = $ff, takeObjectOut): its pointers are
; stale, and applying them again (the missile slot is taken out when the fireball explodes, then moved into the shooter's sector at the next shot) relinks the neighbours it had: an object in
; two lists, a list that loops back on itself (the renderer's collection of a sector's objects never ended)

	tay
	lax objSec,y
	bmi _removeObjectFromSector_top_skip2
	tya
	cmp sectorFirstObj,x
	bne _removeObjectFromSector_top_notfirst
	lda sectorNextObj,y
	sta sectorFirstObj,x

_removeObjectFromSector_top_notfirst:
	lda sectorPrevObj,y
	bmi _removeObjectFromSector_top_skip
	tax
	lda sectorNextObj,y
	sta sectorNextObj,x
_removeObjectFromSector_top_skip:
	lda sectorNextObj,y
	bmi _removeObjectFromSector_top_skip2
	tax
	lda sectorPrevObj,y
	sta sectorPrevObj,x
_removeObjectFromSector_top_skip2:
	rts
			; .endproc

_addObjectToSector:	; .proc _addObjectToSector
; A contains object index
; TOS contains sector index
	tax
	ldy #0
	lda (sp),y
	jsr addObjectToSector
	jmp incsp1
			; .endproc

moveObjectToSector:
; A - the sector, X - the object: out of its sector's list, into the new one's (the sector $ff: into none)
	sta sectorIndex
	stx objectIndex
	txa
	jsr _removeObjectFromSector
	lda sectorIndex
	ldx objectIndex
	jsr addObjectToSector
	lda sectorIndex
	sta objSec,x
	rts

takeObjectOut:
; A - the object: out of the world (of its sector's list, and in no sector)
	pha
	jsr _removeObjectFromSector
	pla
	tay
	lda #$ff
	sta objSec,y
	rts

_getNumEnemies:	; .proc _getNumEnemies
	lda numEnemies
	ldx #0
	rts
			; .endproc

visitedSectors:
	!fill 64, 0

_resetSectorsVisited:	; .proc _resetSectorsVisited
	ldx mapAsm__numSectors
	lda #0
mapAsm_u2:
	sta visitedSectors,x
	dex
	bpl mapAsm_u2
	rts
			; .endproc

numVisitedSecrets:
	!byte 0

_getNumVisitedSecrets:	; .proc _getNumVisitedSecrets
	lda #0
	sta numVisitedSecrets
	ldx numSecrets
	dex
_getNumVisitedSecrets_secretLoop:
	ldy secretSectors,x
	lda visitedSectors,y
	beq mapAsm_u3
	inc numVisitedSecrets
mapAsm_u3:
	dex
	bpl _getNumVisitedSecrets_secretLoop
	lda numVisitedSecrets
	ldx #0
	rts
			; .endproc

;; TWF TODO : no need to waste this much space on door status
_resetDoorClosedAmounts:	; .proc _resetDoorClosedAmounts
	ldy #0
_resetDoorClosedAmounts_resetDoorsLoop:
	lda edgeTex,y
	bmi mapAsm_rdd	; a door (the types 8 and up): shut
	tax
	and #$c0
	cmp #$40	; a switch (the types 4-7): dark, if it was lit (the appearance 7 -> 5)
	bne mapAsm_rdn
	txa
	and #$0f
	cmp #EDGE_APP_LIT
	bne mapAsm_rdn
	txa
	sec
	sbc #EDGE_APP_LIT - EDGE_APP_SWITCH
	sta edgeTex,y
mapAsm_rdn:
	lda #0
	beq mapAsm_u4	; (always)
mapAsm_rdd:
	lda #1
mapAsm_u4:
	sta doorStatus,y
	iny
	cpy #240
	bne _resetDoorClosedAmounts_resetDoorsLoop
	rts
			; .endproc

_basicOpenDoor:	; .proc _basicOpenDoor
	tay
	lda #0
	sta doorStatus,y
	rts
			; .endproc

_isEdgeDoor:	; .proc _isEdgeDoor
	tay
	ldx #0
	lda edgeTex,y
	bpl mapAsm_u5	; the types 8 and up are doors
	inx
mapAsm_u5:
	txa
	rts
			; .endproc

; A = a switch edge (type 4-7): lit (its appearance the switch, 5, becomes the lit one, 7: the renderer draws it as the texture 5 with white cells). Any other appearance stays. Clobbers A X
_switchLit:
	tax
	lda edgeTex,x
	and #$0f
	cmp #EDGE_APP_SWITCH
	bne mapAsm_sl
	inc edgeTex,x
	inc edgeTex,x
mapAsm_sl:
	rts

; Y = a door that has just shut: the switch that opened it goes dark (lit 7 -> 5): the edge before it if that is a switch of type 5 (opens the next edge), the one after it if type 7 (opens the edge before it). Keeps Y. Clobbers A X
_switchesDark:
	tya
	tax
	beq mapAsm_sd1	; (edge 0: none before it)
	dex
	lda edgeTex,x
	and #$f0
	cmp #$50
	bne mapAsm_sd1
	jsr mapAsm_dark
mapAsm_sd1:
	tya
	tax
	inx
	cpx #240
	bcs mapAsm_sd2
	lda edgeTex,x
	and #$f0
	cmp #$70
	bne mapAsm_sd2
	jsr mapAsm_dark
mapAsm_sd2:
	rts
mapAsm_dark:
	lda edgeTex,x
	and #$0f
	cmp #EDGE_APP_LIT
	bne mapAsm_sd3
	dec edgeTex,x
	dec edgeTex,x
mapAsm_sd3:
	rts

_isEdgeSwitch:	; .proc _isEdgeSwitch
	tay
	ldx #0
	lda edgeTex,y
	and #$C0
	cmp #$40	; the types 4-7 are switches
	bne mapAsm_u6
	inx
mapAsm_u6:
	txa
	rts
			; .endproc

; ----------------------------
; transform sector
; ----------------------------

; x = vx - px
; y = vy - py

; x = x*cosa - y*sina
; y = y*cosa + x*sina
; (4 16.8 multiplies)

; x = (vx-px)*cosa - (vy-py)*sina
;   = vx*cosa - vy*sina - px*cosa + py*sina
; y = (vy-py)*cosa + (vx-px)*sina
;   = vy*cosa + vx*sina - py*cosa - px*sina
; (4 8.8 multiplies per vert + 4 16.8 multiplies per screen!)
; requires a little more summing
; ah, but we know vx and vy are always positive
; balls, we do not know that at all

; pre-transform

pxcosa:
	!word 0
pysina:
	!word 0
pycosa:
	!word 0
pxsina:
	!word 0
pysina_minus_pxcosa:
	!word 0
pycosa_plus_pxsina:
	!word 0

_preTransformSectors:	; .proc _preTransformSectors
	lda cosa
	jsr _fastMultiplySetup16x8
	lda cameraX
	ldx cameraX+1
	jsr _fastMultiply16x8
	sta pxcosa
	stx pxcosa+1
	lda cameraY
	ldx cameraY+1
	jsr _fastMultiply16x8
	sta pycosa
	stx pycosa+1

	lda sina
	jsr _fastMultiplySetup16x8
	lda cameraX
	ldx cameraX+1
	jsr _fastMultiply16x8
	sta pxsina
	stx pxsina+1
	lda cameraY
	ldx cameraY+1
	jsr _fastMultiply16x8
	sta pysina
	stx pysina+1

	sec
	lda pysina
	sbc pxcosa
	sta pysina_minus_pxcosa
	lda pysina+1
	sbc pxcosa+1
	sta pysina_minus_pxcosa+1

	clc
	lda pycosa
	adc pxsina
	sta pycosa_plus_pxsina
	lda pycosa+1
	adc pxsina+1
	sta pycosa_plus_pxsina+1
!ifopt HALFRES=1
; the inline products' table operands (127 + m, 127 - m), m = cosa, sina: the sites of _transformSectorToScreenSpace
	lda cosa
	clc
	adc #127
	sta tsXc1+1
	sta tsXc3+1
	sta tsYc1+1
	sta tsYc3+1
	lda #127
	sec
	sbc cosa
	sta tsXc2+1
	sta tsXc4+1
	sta tsYc2+1
	sta tsYc4+1
	lda sina
	clc
	adc #127
	sta tsXs1+1
	sta tsXs3+1
	sta tsYs1+1
	sta tsYs3+1
	lda #127
	sec
	sbc sina
	sta tsXs2+1
	sta tsXs4+1
	sta tsYs2+1
	sta tsYs4+1
!endif

	rts
			; .endproc	; _preTransformSectors

!ifopt HALFRES=1
; The vertices of the sector (A) to the screen: x' = 2 (vx cos - vy sin + K2), y' = 2 (vx sin + vy cos - K1) (K1, K2: _preTransformSectors), a depth class and the screen column. One pass, the four
; products inline: v * m = floor((v + m)^2 / 4) - floor((v - m)^2 / 4) from two entries of square2 whose index is the biased coordinate (v ^ $80 = v + 128) plus 127 + m and 127 - m, whose arguments v + m, v - m
; are signed (sintab is within +-127: the indexes stay in 0..509): no sign fix. The sums are modulo 2^16, as before.
_transformSectorToScreenSpace:
	tax
	ldy secNumVerts,x
	dey
; the sector's slots in slotVert (page aligned: the operand's low byte is the sector's first slot)
	clc
	lda secBaseLo,x
	adc #<slotVert
	sta tsLd+1
	lda secBaseHi,x
	adc #>slotVert
	sta tsLd+2
tsLoop:
tsLd:
	ldx slotVert,y
	lda vertY,x
	eor #$80
	sta tsUy
	lda vertX,x
	eor #$80
	tax
	sec
tsXc1:	lda square2_lo,x	; + 127 + m
tsXc2:	sbc square2_lo,x	; + 127 - m
	sta tsPxc
tsXc3:	lda square2_hi,x
tsXc4:	sbc square2_hi,x
	sta tsPxc+1
	sec
tsXs1:	lda square2_lo,x	; + 127 + m
tsXs2:	sbc square2_lo,x	; + 127 - m
	sta tsPxs
tsXs3:	lda square2_hi,x
tsXs4:	sbc square2_hi,x
	sta tsPxs+1
	ldx tsUy
	sec
tsYs1:	lda square2_lo,x	; + 127 + m
tsYs2:	sbc square2_lo,x	; + 127 - m
	sta tsPys
tsYs3:	lda square2_hi,x
tsYs4:	sbc square2_hi,x
	sta tsPys+1
	sec
tsYc1:	lda square2_lo,x	; + 127 + m
tsYc2:	sbc square2_lo,x	; + 127 - m
	sta tsPyc
tsYc3:	lda square2_hi,x
tsYc4:	sbc square2_hi,x
	sta tsPyc+1
; x' = 2 (vx cos - vy sin + K2)
	lda tsPxc
	sec
	sbc tsPys
	sta tsT
	lda tsPxc+1
	sbc tsPys+1
	tax
	lda tsT
	clc
	adc pysina_minus_pxcosa
	sta tsT
	txa
	adc pysina_minus_pxcosa+1
	asl tsT
	rol
	sta xfvertXhi,y
	lda tsT
	sta xfvertXlo,y
; y' = 2 (vx sin + vy cos - K1)
	lda tsPxs
	clc
	adc tsPyc
	sta tsT
	lda tsPxs+1
	adc tsPyc+1
	tax
	lda tsT
	sec
	sbc pycosa_plus_pxsina
	sta tsT
	txa
	sbc pycosa_plus_pxsina+1
	asl tsT
	rol
	sta xfvertYhi,y
	lda tsT
	sta xfvertYlo,y
; the depth class (0 behind the camera, 1 on its plane, 2 in front)
	lda xfvertYhi,y
	bmi tsBehind
	bne tsFront
	lda xfvertYlo,y
	bne tsFront
	lda #1
	bne tsCls
tsBehind:
	lda #0
tsCls:
	sta xfvertCls,y
	lda xfvertXhi,y	; not in front: the screen column is the far end on the point's side
	bpl tsXpos
	lda #$c0
	bmi tsOver
tsXpos:
	lda #$3f
tsOver:
	sta xfvertScreenX,y
	dey
	bpl tsLoopJ
	rts
tsLoopJ:
	jmp tsLoop
; in front: sx = clamp(32 x' / y'), the log difference of the two (exp2 is one byte for a result under 64, which is all that is kept: a log difference of -2 or over is a result of 64 or over: the clamp)
tsFront:
	lda #2
	sta xfvertCls,y
	sty vertexCounter
	lda xfvertXlo,y
	ora xfvertXhi,y
	beq tsZero
	lda xfvertYlo,y
	ldx xfvertYhi,y
	jsr log2
!ifopt HALFRES=1
	sec
	sbc #$52	; K = 40 = 32 * 1.25 columns per x' / y' (HALFRES): log2 1.25 = 0.3219, $52 of the 8.8
	sta tsLq
	txa
	sbc #0
	clc
	adc #(8-5)
!else
	sta tsLq
	txa
	clc
	adc #(8-5)	; the 8.8 of log and exp, and the slope's shift of 5 (SLOPE64)
!endif
	sta tsEq
	ldy vertexCounter
	lda xfvertXhi,y
	sta tsSg
	lda xfvertXlo,y
	ldx tsSg
	bpl tsPos
	eor #$ff	; |x'|
	clc
	adc #1
	tay
	txa
	eor #$ff
	adc #0
	tax
	tya
tsPos:
	jsr log2
	sec
	sbc tsLq
	tay
	txa
	sbc tsEq
	tax
	clc
	adc #2	; v >= -2: 2^v * 256 * (1 + f) is 64 or over: the clamp
	bpl tsClamp
	tya
	jsr exp2	; under 64: the low byte
	ldy tsSg
	bpl tsSet
!ifopt HALFRES=1
	eor #$ff	; the floor: -m - 1 (the eye is behind the column x = -1: a column is left of a vertex when its centre is)
!else
	eor #$ff
	clc
	adc #1
!endif
tsSet:
	ldy vertexCounter
	sta xfvertScreenX,y
	dey
	bmi tsRet
	jmp tsLoop
tsClamp:
	ldy tsSg
	bmi tsClampN
	lda #$3f
	bne tsSet
tsClampN:
	lda #$c0
	bne tsSet
tsZero:
	lda #0
	beq tsSet
tsRet:
	rts
!else
_transformSectorToScreenSpace:	; .proc _transformSectorToScreenSpace
; A is the sector index
	tax
	ldy secNumVerts,x
	dey
	sty vertexCount

; loop and transform

; the sector's slots in slotVert (page aligned: the operand's low byte is the sector's first slot)
	clc
	lda secBaseLo,x
	adc #<slotVert
	sta _transformSectorToScreenSpace_modify1+1
	sta _transformSectorToScreenSpace_modify2+1
	lda secBaseHi,x
	adc #>slotVert
	sta _transformSectorToScreenSpace_modify1+2
	sta _transformSectorToScreenSpace_modify2+2

	lda cosa
	jsr _fastMultiplySetup8x8

	ldy vertexCount

_transformSectorToScreenSpace_loop1:
_transformSectorToScreenSpace_modify1:
	ldx slotVert,y
	stx _transformSectorToScreenSpace_modify1a+1
	lda vertX,x
	jsr _fastMultiply8x8
	sta xfvertXlo,y
	txa
	sta xfvertXhi,y

_transformSectorToScreenSpace_modify1a:
	ldx #0	; global vertex index
	lda vertY,x
	jsr _fastMultiply8x8
	sta xfvertYlo,y
	txa
	sta xfvertYhi,y

	dey
	bpl _transformSectorToScreenSpace_loop1

	lda sina
	jsr _fastMultiplySetup8x8

	ldy vertexCount

_transformSectorToScreenSpace_loop2:
_transformSectorToScreenSpace_modify2:
	ldx slotVert,y
	stx _transformSectorToScreenSpace_modify2a+1
	lda vertX,x
	jsr _fastMultiply8x8
; y = vy*cosa + vx*sina - py*cosa - px*sina
	clc
	adc xfvertYlo,y
	sta PRODUCT
	txa
	adc xfvertYhi,y
	tax
	sec
	lda PRODUCT
	sbc pycosa_plus_pxsina
	sta PRODUCT
	txa
	sbc pycosa_plus_pxsina+1

	asl PRODUCT
	rol
	sta xfvertYhi,y
	lda PRODUCT
	sta xfvertYlo,y

_transformSectorToScreenSpace_modify2a:
	ldx #0	; global vertex index
	lda vertY,x
	jsr _fastMultiply8x8
; x = vx*cosa - vy*sina - px*cosa + py*sina
	sec
	lda xfvertXlo,y
	sbc PRODUCT
	sta PRODUCT
	lda xfvertXhi,y
	sbc PRODUCT+1
	tax
	clc
	lda PRODUCT
	adc pysina_minus_pxcosa
	sta PRODUCT
	txa
	adc pysina_minus_pxcosa+1

	asl PRODUCT
	rol
	sta xfvertXhi,y
	lda PRODUCT
	sta xfvertXlo,y

; to finish, need to do the division

	lda xfvertYhi, y
	bmi _transformSectorToScreenSpace_Ymin
	bne _transformSectorToScreenSpace_Ypos
	lda xfvertYlo, y
	bne _transformSectorToScreenSpace_Ypos
	lda #1	; the vertex's depth class (xfvertCls): 0 behind the camera, 1 on its plane, 2 in front
	bne _transformSectorToScreenSpace_Ycls
_transformSectorToScreenSpace_Ymin:
	lda #0
_transformSectorToScreenSpace_Ycls:
	sta xfvertCls,y
_transformSectorToScreenSpace_Yneg:
	lda xfvertXhi, y
	bpl _transformSectorToScreenSpace_Xpos
	lda #$c0
	bmi _transformSectorToScreenSpace_over
_transformSectorToScreenSpace_Xpos:
	lda #$3f
_transformSectorToScreenSpace_over:
	sta xfvertScreenX, y
	bne _transformSectorToScreenSpace_continue
_transformSectorToScreenSpace_Ypos:
	lda #2
	sta xfvertCls,y
	sty vertexCounter
	lda xfvertXlo, y
	sta tmp1
	lda xfvertXhi, y
	sta tmp2
	ldy vertexCounter
	lda xfvertYlo, y
	ldx xfvertYhi, y
	jsr _leftShift4ThenDiv
	jsr clampIntToChar

	ldy vertexCounter
	sta xfvertScreenX, y

_transformSectorToScreenSpace_continue:
	dey
	bmi mapAsm_u7
	jmp _transformSectorToScreenSpace_loop2
mapAsm_u7:
	rts
			; .endproc	;_transformSectorToScreenSpace
!endif

; (the player's push-out, asm/hrpush.asm, does not use the old overlap test)
!ifopt HALFRES=1
!segment BSS
; _transformSectorToScreenSpace: the products and the division
tsUy:
	!fill 1, 0
tsT:
	!fill 1, 0
tsPxc:
	!fill 2, 0
tsPxs:
	!fill 2, 0
tsPys:
	!fill 2, 0
tsPyc:
	!fill 2, 0
tsLq:
	!fill 1, 0
tsEq:
	!fill 1, 0
tsSg:
	!fill 1, 0
!endif

!segment BSS
; _getEdgeIndex: its arguments (the image of the stack frame it used to have; the last argument first). A procedure: not recursive, not run from an interrupt.
_getEdgeIndex_args:
	!fill 1, $00

!segment BSS
; _getNextEdge: its arguments (the image of the stack frame it used to have; the last argument first). A procedure: not recursive, not run from an interrupt.
_getNextEdge_args:
	!fill 1, $00

!segment BSS
; _getOtherSector: its arguments (the image of the stack frame it used to have; the last argument first). A procedure: not recursive, not run from an interrupt.
_getOtherSector_args:
	!fill 1, $00

!segment BSS
; _setObjectX: its arguments (the image of the stack frame it used to have; the last argument first). A procedure: not recursive, not run from an interrupt.
_setObjectX_args:
	!fill 1, $00

!segment BSS
; _setObjectY: its arguments (the image of the stack frame it used to have; the last argument first). A procedure: not recursive, not run from an interrupt.
_setObjectY_args:
	!fill 1, $00

!segment BSS
!segment BSS
; _setObjectType: its arguments (the image of the stack frame it used to have; the last argument first). A procedure: not recursive, not run from an interrupt.
_setObjectType_args:
	!fill 1, $00

!segment BSS
; _getVertexIndex: its arguments (the image of the stack frame it used to have; the last argument first). A procedure: not recursive, not run from an interrupt.
_getVertexIndex_args:
	!fill 1, $00
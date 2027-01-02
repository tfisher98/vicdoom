; e1m9  (level 9: sector, vertex, edge and object tables (src/levels/e1m9.s))
; exports: (none)
; imports: (none)

!segment MAPDATA
; sector data
e1m9__secVerts:
	!byte 0, 1, 2, 3, 3, 2, 1, 0
	!fill 504, 0

e1m9__secEdges:
	!byte 1, 2, 3, 0, 3, 4, 3, 4
	!fill 504, 0

; summary data (8 bytes)
e1m9__numVerts:
	!byte 4
e1m9__numEdges:
	!byte 4
e1m9__numSectors:
	!byte 1
e1m9__numObj:
	!byte 1
e1m9__playerSpawnX:
	!byte 1
e1m9__playerSpawnY:
	!byte -10
e1m9__playerSpawnAngle:
	!byte 0
e1m9__playerSpawnSector:
	!byte 0
e1m9__numEnemies:
	!byte 1
e1m9__numItems:
	!byte 0
e1m9__numSecrets:
	!byte 0
e1m9__parTime:
	!byte 30
e1m9__secretSectors:
	!fill 8, 0

; sector info
e1m9__secNumVerts:
	!byte 4
	!fill 63, 0

; the colour scheme of each sector (0-2: the global colours of the view, asm/charhalf.asm cqSchemes)
e1m9__secColor:
	!fill 64, 0

; object data
e1m9__objXhi:
	!byte -1
	!fill 47, 0

e1m9__objYhi:
	!byte 10
	!fill 47, 0

e1m9__objType:
	!byte 1
	!fill 47, 0

e1m9__objSec:
	!byte 0
	!fill 47, 0

; vertex data
e1m9__vertX:
	!byte -20, -20, 20, 20
	!fill 156, 0

e1m9__vertY:
	!byte -20, 20, 20, -20
	!fill 156, 0

; edge data (edgeTex = type * 16 + appearance)
e1m9__edgeTex:
	!byte 0, 0, 0, 0
	!fill 236, 0

e1m9__edgeSec1:
	!byte -1, -1, -1, -1
	!fill 236, 0

e1m9__edgeSec2:
	!byte -1, -1, -1, -1
	!fill 236, 0

e1m9__edgeLen:
	!byte 40, 40, 40, 40
	!fill 236, 0



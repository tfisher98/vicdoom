; zeropage  (translated from zeropage.s by ca65tr.mjs)
; exports: (none)
; imports: (none)


!segment ZEROPAGE

;; hardware addresses $00 - $01
;; cc65 addresses $02 .. $15

;; playsound : IRQ access : TODO move out of ZP
soundPointer = $30
soundPointer_hi = $31
songindex = $32
songindex_hy = $33
;; updateInput : IRQ access : TODO move out of ZP
keys = $34	; 1 byte
ctrlKeys = $35
numkeys = $36

;; core_math
tmple = $40
tmps = $41
;; drawColumn
tmp = $42
tmp_hi = $43
texIndex = $44
texI = $45
curX = $46	; 1 byte
texY = $47
texY_hi = $48
height = $49
fullheight = $4a
;; core_math
savex = $4c
savex_hi = $4d
;; core_math / mapAsm
angle = $50
cosa = $51
sina = $52
cameraX = $57	; 1 byte
cameraX_hi = $58
cameraY = $59	; 1 byte
cameraY_hi = $5a
_playera = $50	; alias of angle : TODO consolidate
_playerx = $57	; alias of cameraX : TODO rename
_playery = $59	; alias of cameraY : TODO rename
;; core_math
T1 = $5b
T2 = $5c
T2_hi = $5d
PRODUCT = $5e
PRODUCT_hi = $5f
;; mapAsm
vertexCount = $60
vertexCounter = $61
vertexCounterPP = $62
x_L = $63	; 2 bytes
x_R = $65
outsideSector = $67
;; core_math / mapAsm
xToTransform = $68
xToTransform_hi = $69
yToTransform = $6a
yToTransform_hi = $6b

;; drawLine
x0 = $6c
y0 = $6e
x1 = $70
y1 = $72	; 2 bytes
dx = $74	; 1 byte
dy = $75	; 1 byte
sx = $76
sy = $78
ndxp1 = $7a
err = $7b
addr = $7c	; 2 bytes
chk = $7e
drewAPixel = $7f

;; mapAsm
edgeIndex = $80
sectorIndex = $81	; 1 byte
numberOfVerts = $82

;; C=128 Kernal
;; many addresses $90-$f8
KEY_COUNT = $D0
SHFLG = $D3

KEYD = $34A


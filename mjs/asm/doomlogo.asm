; doomlogo  (translated from doomlogo.s by ca65tr.mjs)
; exports: _drawLogo
; imports: (none)


!segment CODE

doomlogo__bitmap = $2200

logo:
; ---- begin include doomlogo.inc
	!byte 42, 47, 47, 46, 46, 46, 46, 34, 38, 38, 41, 38, 41, 38, 41, 36
	!byte 168, 254, 254, 174, 46, 98, 102, 102, 150, 86, 153, 100, 144, 64, 0, 0
	!byte 10, 47, 111, 110, 110, 98, 102, 102, 101, 73, 2, 0, 0, 0, 0, 0
	!byte 168, 254, 254, 174, 46, 110, 98, 166, 86, 153, 100, 144, 0, 0, 0, 0
	!byte 10, 47, 111, 110, 110, 110, 98, 102, 101, 25, 6, 1, 0, 0, 0, 0
	!byte 168, 254, 254, 174, 46, 98, 102, 166, 86, 152, 96, 128, 0, 0, 0, 0
	!byte 40, 46, 111, 111, 111, 99, 102, 102, 102, 102, 26, 6, 0, 0, 0, 0
	!byte 10, 46, 190, 254, 254, 254, 62, 98, 102, 166, 106, 102, 106, 102, 26, 6

; ---- end include

_drawLogo:

;;;  todo : colors
;; lda #(8+2)			
;; sta $900f

;; ldy #0
;; lda #(8+7)
;; color:
;; sta $942c,y
;; iny
;; bne color

	ldx #0
	ldy #0

copy1:
	lda logo,x
	inx
	sta doomlogo__bitmap,y
	iny
	sta doomlogo__bitmap,y
	iny
	sta doomlogo__bitmap,y
	iny
	sta doomlogo__bitmap,y
	iny
	bne copy1

copy2:
	lda logo,x
	inx
	sta doomlogo__bitmap+$100,y
	iny
	sta doomlogo__bitmap+$100,y
	iny
	sta doomlogo__bitmap+$100,y
	iny
	sta doomlogo__bitmap+$100,y
	iny
	bne copy2

	rts


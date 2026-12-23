; core_math  (translated from core_math.s by ca65tr.mjs)
; exports: log2 exp2 _div88 _div128over _transformxy _transformx _leftShift4ThenDiv _getObjectTexIndex _setCameraAngle _get_sin _get_cos _getSinOf _getCosOf _generateMulTab _fastMultiplySetup8x8 _fastMultiply8x8 _fastMultiplySetup16x8 _fastMultiply16x8 _fastMultiplySetup16x8e24 _fastMultiply16x8e24 _sqrt24
; imports: sp sreg tmple tmps tmp savex angle cosa sina cameraX cameraY T1 T2 PRODUCT xToTransform yToTransform






;; cc65 zeropage

;; zeropage used locally -- candidate for consolidation

;; zeropage used externally

!segment LUTS

log2tab:

	!byte 0, 1, 3, 4, 6, 7, 9, 10, 11, 13, 14, 16, 17, 18, 20, 21
	!byte 22, 24, 25, 26, 28, 29, 30, 32, 33, 34, 36, 37, 38, 40, 41, 42
	!byte 44, 45, 46, 47, 49, 50, 51, 52, 54, 55, 56, 57, 59, 60, 61, 62
	!byte 63, 65, 66, 67, 68, 69, 71, 72, 73, 74, 75, 77, 78, 79, 80, 81
	!byte 82, 84, 85, 86, 87, 88, 89, 90, 92, 93, 94, 95, 96, 97, 98, 99
	!byte 100, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 116, 117
	!byte 118, 119, 120, 121, 122, 123, 124, 125, 126, 127, 128, 129, 130, 131, 132, 133
	!byte 134, 135, 136, 137, 138, 139, 140, 141, 142, 143, 144, 145, 146, 147, 148, 149

	!byte 150, 151, 152, 153, 154, 155, 155, 156, 157, 158, 159, 160, 161, 162, 163, 164
	!byte 165, 166, 167, 168, 169, 169, 170, 171, 172, 173, 174, 175, 176, 177, 178, 178
	!byte 179, 180, 181, 182, 183, 184, 185, 185, 186, 187, 188, 189, 190, 191, 192, 192
	!byte 193, 194, 195, 196, 197, 198, 198, 199, 200, 201, 202, 203, 203, 204, 205, 206
	!byte 207, 208, 208, 209, 210, 211, 212, 212, 213, 214, 215, 216, 216, 217, 218, 219
	!byte 220, 220, 221, 222, 223, 224, 224, 225, 226, 227, 228, 228, 229, 230, 231, 231
	!byte 232, 233, 234, 234, 235, 236, 237, 238, 238, 239, 240, 241, 241, 242, 243, 244
	!byte 244, 245, 246, 247, 247, 248, 249, 249, 250, 251, 252, 252, 253, 254, 255, 255

exp2tab:

	!byte 0, 1, 1, 2, 3, 3, 4, 5, 5, 6, 7, 8, 8, 9, 10, 10
	!byte 11, 12, 13, 13, 14, 15, 16, 16, 17, 18, 19, 19, 20, 21, 22, 22
	!byte 23, 24, 25, 25, 26, 27, 28, 28, 29, 30, 31, 31, 32, 33, 34, 35
	!byte 35, 36, 37, 38, 39, 39, 40, 41, 42, 43, 43, 44, 45, 46, 47, 48
	!byte 48, 49, 50, 51, 52, 53, 53, 54, 55, 56, 57, 58, 58, 59, 60, 61
	!byte 62, 63, 64, 64, 65, 66, 67, 68, 69, 70, 71, 71, 72, 73, 74, 75
	!byte 76, 77, 78, 79, 80, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90
	!byte 91, 92, 93, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105

	!byte 106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120, 121
	!byte 122, 123, 124, 125, 126, 127, 128, 129, 130, 131, 132, 134, 135, 136, 137, 138
	!byte 139, 140, 141, 142, 143, 144, 145, 146, 147, 149, 150, 151, 152, 153, 154, 155
	!byte 156, 157, 159, 160, 161, 162, 163, 164, 165, 167, 168, 169, 170, 171, 172, 173
	!byte 175, 176, 177, 178, 179, 180, 182, 183, 184, 185, 186, 188, 189, 190, 191, 192
	!byte 194, 195, 196, 197, 199, 200, 201, 202, 204, 205, 206, 207, 209, 210, 211, 212
	!byte 214, 215, 216, 217, 219, 220, 221, 223, 224, 225, 227, 228, 229, 230, 232, 233
	!byte 234, 236, 237, 238, 240, 241, 242, 244, 245, 247, 248, 249, 251, 252, 253, 255

sintab:

	!byte 0, 12, 24, 36, 48, 59, 70, 80, 89, 98, 105, 112, 117, 121, 124, 126
	!byte 127, 126, 124, 121, 117, 112, 105, 98, 89, 80, 70, 59, 48, 36, 24, 12
	!byte 0, -12, -24, -36, -48, -59, -70, -80, -89, -98, -105, -112, -117, -121, -124, -126
	!byte -127, -126, -124, -121, -117, -112, -105, -98, -89, -80, -70, -59, -48, -36, -24, -12

!segment CODE





; ---------------------------------------------------------------
; unsigned int __near__ __fastcall__ log2 (unsigned int x)
; ---------------------------------------------------------------

;      int e = 8;
;      while (x < 256)
;      {
;         x <<= 1;
;         --e;
;      }
;      while (x > 511)
;      {
;         x >>= 1;
;         ++e;
;      }
;      v = e*256 + log2[x&255];

;;;  optimized version : average 55 cycles
;;;  code structure chosen based on branch frequency 
log2:	; .proc log2
	sta tmple
	txa
	beq log2_shiftup
	ldx #0
log2_shiftdown:
	lsr
	beq log2_finishedshifting
	ror tmple
	inx
	lsr
	beq log2_finishedshifting
	ror tmple
	inx
	bne log2_shiftdown	; always taken
log2_shiftup2:
	dex
	asl tmple
	rol
	bne log2_finishedshifting
log2_shiftup:
	dex
	asl tmple
	rol
	beq log2_shiftup2
log2_finishedshifting:
	ldy tmple
	lda log2tab,y
	rts
			; .endproc

; ---------------------------------------------------------------
; unsigned int __near__ __fastcall__ exp2 (unsigned int x)
; ---------------------------------------------------------------

;      int e = v/256;
;      int m = v&255;
;      int i = 256 + exp2[m];
;      while (e > 8)
;      {
;         i *= 2;
;         e--;
;      }
;      while (e < 8)
;      {
;         i /= 2;
;         e++;
;      }
;;; optimized : average 67 cycles? should be ~3 less than original
exp2:	; .proc exp2
	tay
	lda #1
	sta tmple
	lda exp2tab,y
	cpx #0
	bpl exp2_maybeshiftup
exp2_shiftdown:
	lsr tmple
	ror
	inx
	beq exp2_done
	lsr tmple
	ror
	inx
	bne exp2_shiftdown
	ldx tmple
	rts
exp2_shiftup:
	asl
	rol tmple
	dex
exp2_maybeshiftup:
	bne exp2_shiftup
exp2_done:
	ldx tmple
	rts
			; .endproc


; ---------------------------------------------------------------
; unsigned int __near__ __fastcall__ _div88(unsigned int x, unsigned int y)
; ---------------------------------------------------------------

_div88:	; .proc _div88
	jsr log2
	sta tmp+2
	stx tmp+3
	ldy #1
	lax (sp),y
	dey
	lda (sp),y
	inc sp
	inc sp
	jsr log2
	sec
	sbc tmp+2
	tay
	txa
	sbc tmp+3
	tax
	tya
	jmp exp2
			; .endproc

;;; same as div88(128,x.a)
;;; log2(128) = ff.00
;;; compute exp2(ff.00-log2(x.a))  ; let rx.ra = log2(x.a)
;;;   = exp2( ff.00 + rx^ff.ra^ff + 00.01 )
;;;   = exp2( rx^ff.ra^ff + ff.01 )
_div128over:	; .proc _div128over
	jsr log2
	eor #$ff
	clc
	adc #$01
	tay
	txa
	eor #$ff
	adc #$ff
	tax
	tya
	jmp exp2
			; .endproc

; ---------------------------------------------------------------
; int __near__ __fastcall__ _transformxy(void)
; int __near__ __fastcall__ _transformy(void)
; ---------------------------------------------------------------
;
; x = x*cosa - y*sina
; y = x*sina + y*cosa

_transformxy:	; .proc _transformxy

	sec
	sbc cameraY
	sta yToTransform
	txa
	sbc cameraY+1
	sta yToTransform+1

	ldy #1
	lax (sp),y
	dey
	lda (sp),y
	sec
	sbc cameraX
	sta xToTransform
	txa
	sbc cameraX+1
	sta xToTransform+1

	lda sina
	jsr _fastMultiplySetup16x8

	lda xToTransform
	ldx xToTransform+1
	jsr _fastMultiply16x8
	sta tmp
	stx tmps

	lda yToTransform
	ldx yToTransform+1
	jsr _fastMultiply16x8
	sta savex
	stx savex+1

	lda cosa
	jsr _fastMultiplySetup16x8

	lda yToTransform
	ldx yToTransform+1
	jsr _fastMultiply16x8
	clc
	adc tmp
	tay
	txa
	adc tmps
	sta tmps

; multiply by two
	tya
	asl
	rol tmps
	ldx tmps

	jmp incsp2

			; .endproc

_transformx:	; .proc _transformx

	lda xToTransform
	ldx xToTransform+1
	jsr _fastMultiply16x8
	sec
	sbc savex
	tay
	txa
	sbc savex+1
	sta savex+1

; multiply by two
	tya
	asl
	rol savex+1
	ldx savex+1

	rts

			; .endproc

; ---------------------------------------------------------------
; int __near__ __fastcall__ _leftShift4ThenDiv(int p, unsigned int q)
; ---------------------------------------------------------------

_leftShift4ThenDiv:	; .proc _leftShift4ThenDiv

	jsr log2
	sta tmp
	txa
	clc
	adc #(8-4)	; compensate for 8.8 assumption in log and exp, and right shift denom
	sta tmp+1

	ldy #1
	lax (sp),y
	dey
	lda (sp),y
	cmp #0
	bne _leftShift4ThenDiv_xnotzero
	cpx #0
	bne _leftShift4ThenDiv_xnotzero
	jmp _leftShift4ThenDiv_pwaspos

_leftShift4ThenDiv_xnotzero:
	stx tmps
	cpx #0
	bpl _leftShift4ThenDiv_pispos

	clc
	eor #$FF
	adc #1
	tay
	txa
	eor #$FF
	adc #0
	tax
	tya

_leftShift4ThenDiv_pispos:
	jsr log2
	stx tmp+3

	sec
	sbc tmp
	tay
	lda tmp+3
	sbc tmp+1
	tax
	tya
	jsr exp2

	ldy tmps
	cpy #0
	bpl _leftShift4ThenDiv_pwaspos

	clc
	eor #$FF
	adc #1
	tay
	txa
	eor #$FF
	adc #0
	tax
	tya

_leftShift4ThenDiv_pwaspos:
	inc sp
	inc sp
	rts

			; .endproc

; ---------------------------------------------------------------
; unsigned char __fastcall__ _getObjectTexIndex(unsigned int halfWidth, unsigned int x);
; ---------------------------------------------------------------

_getObjectTexIndex:	; .proc _getObjectTexIndex

	cmp #0
	bne _getObjectTexIndex_txnotzero
	cpx #0
	bne _getObjectTexIndex_txnotzero
	jmp incsp2

_getObjectTexIndex_txnotzero:

; 2*x + 1
	stx tmp+1
	asl
	rol tmp+1
	clc
	adc #1
	tay
	lda tmp+1
	adc #0
	tax
	tya

; log, then multiply by 16/4 (tex width/4) and divide by 256
	jsr log2
	sta tmp
	txa
	sec
	sbc #6
	sta tmp+1

; take log of w
	ldy #1
	lax (sp),y
	dey
	lda (sp),y
	jsr log2
	sta tmp+2
	stx tmp+3

; divide, then exp
	lda tmp
	sec
	sbc tmp+2
	tay
	lda tmp+1
	sbc tmp+3
	tax
	tya
	jsr exp2

	and #15

	inc sp
	inc sp
	rts

			; .endproc


; ---------------------------------------------------------------
; void __fastcall__ _setCameraAngle(unsigned char a);
; ---------------------------------------------------------------

_setCameraAngle:	; .proc _setCameraAngle

	sta angle
	tay
	lda sintab,y
	sta sina
	tya
	clc
	adc #16
	and #63
	tay
	lda sintab,y
	sta cosa

	rts

			; .endproc

_get_sin:
	lda sina
	rts

_get_cos:
	lda cosa
	rts

_getSinOf:
	tay
	lda sintab,y
	rts

_getCosOf:
	clc
	adc #16
	and #63
	tay
	lda sintab,y
	rts


;-----------------------------------------------------------
; fast multiply with tables
;-----------------------------------------------------------
; in this case want 16bit signed * 8bit signed = 24bit signed
; but we can drop the least significant byte so the result is
; just 16bit
; ABxC = AxC<<8 + BxC
; need full AxC result but just high byte of BxC
; also, need to convert to unsigned before multiply
; and back again after

!segment HILUTS

multablo:
square1_lo:
	!fill $200, 0
multabhi:
square1_hi:
	!fill $200, 0
multab2lo:
square2_lo:
	!fill $200, 0
multab2hi:
square2_hi:
	!fill $200, 0

!segment CODE

; only touches A
_fastMultiplySetup8x8:
	sta qsm1d+1
	sta qsm3d+1
	sta qsm6d+1
	sta qsm7d+1
	eor #$ff
	sta qsm2d+1
	sta qsm4d+1
;;; extra selfmod here saves avg(0,0,5,8) = 3.25 per product at cost of 8.5 cycles here.
;;; current profiled workload its about a tossup : skip it
;; bmi :+ 			
;; lda #6			; case T1 negative 
;; sta qsm5d+1
;; rts
;; :
;; lda #9			; case T1 positive
;; sta qsm5d+1
	rts

; only touches A and X
_fastMultiply8x8:
	sta T2
	tax
	sec
qsm1d:
	lda square1_lo,x
qsm2d:
	sbc square2_lo,x
	sta PRODUCT
qsm3d:
	lda square1_hi,x
qsm4d:
	sbc square2_hi,x
; fix for sign (see CHacking16)
	cpx #$80	; set carry in case T2 is negative 
qsm5d:
	bcc core_math_u1
qsm6d:
	sbc #0	; subtract T1 (selfmod) in case T2 is negative
core_math_u1:	; branch target with no extra selfmod
qsm7d:
	ldx #0	; T1
	bpl core_math_u2
; branch target extra selfmod case T1 is negative
	sec
	sbc T2
core_math_u2:	; branch target extra selfmod case T1 is positive
	sta PRODUCT+1
	lda PRODUCT
; make sure N is set based on MSB on return
	ldx PRODUCT+1
; return value in AX, but also in PRODUCT/PRODUCT+1 for max flexibility
	rts

_fastMultiplySetup16x8:
	sta T1
	sta hsm1a+1
	sta hsm3a+1
	sta hsm3b+1
	eor #$ff
	sta hsm2a+1
	sta hsm4a+1
	sta hsm4b+1
	rts

_fastMultiply16x8:
; AX=T2 16bit value; y=T1 8bit value
;   A * y = AAaa                                        
;   X * y = BBbb
;       AAaa                                              
;  +  BBbb                                                
; ----------                                              
;   PRODUCT!  high 16 bits of result returned in X:A
; since we are just using the upper 16 bits, we can ignore aa
; we allow one bit of error from not checking if aa should carry  
	sta T2
	tay
	stx T2+1
;; Perform X * y = BBbb
	sec
hsm1a:
	lda square1_lo,x
hsm2a:
	sbc square2_lo,x
	sta _hbb+1
hsm3a:
	lda square1_hi,x
hsm4a:
	sbc square2_hi,x
;; sign fixup : subtract T1 (8bit) in case T2 is negative
	cpx #$80
	bcc core_math_u3
	sbc T1
core_math_u3:
	tax	; x holds PRODUCT+1 from here to return
;; perform A * y = AAaa. ignore aa (lose one bit accuracy from wrong carry)
	sec
hsm3b:
	lda square1_hi,y	; a holds PRODUCT from here to return
hsm4b:
	sbc square2_hi,y
;; add AA+bb and capture its carry to high byte
	clc
_hbb:
	adc #0
	bcc core_math_u4
	inx
core_math_u4:
;; sign fixup : subtract T2 (16bit) in case T1 is negative
	ldy T1
	bpl core_math_u5
	sec
	sbc T2
	tay
	txa
	sbc T2+1
	tax
	tya
core_math_u5:
	rts

_fastMultiplySetup16x8e24:
	sta T1
	sta fsm1a+1
	sta fsm3a+1
	sta fsm1b+1
	sta fsm3b+1
	eor #$ff
	sta fsm2a+1
	sta fsm4a+1
	sta fsm2b+1
	sta fsm4b+1
	rts

_fastMultiply16x8e24:
; AX=T2 16bit value; y=T1 8bit value
;   A * y = AAaa
;   X * y = BBbb
;       AAaa                                              
;  +  BBbb                                                
; ----------                                              
;   PRODUCT! sign extended result returned in sreg+1:sreg:X:A
	sta T2
	tay
	stx T2+1
; Perform X * y = BBbb
	sec
fsm1a:
	lda square1_lo,x
fsm2a:
	sbc square2_lo,x
	sta _fbb+1
fsm3a:
	lda square1_hi,x
fsm4a:
	sbc square2_hi,x
;; sign fixup : subtract T1 (8bit) in case T2 is negative
	cpx #$80
	bcc core_math_u6
	sbc T1
core_math_u6:
	tax	; x holds byte3 from here to sign extension
; Perform A * y = AAaa
	sec
fsm1b:
	lda square1_lo,y
fsm2b:
	sbc square2_lo,y
	sta PRODUCT	; byte1 : eventually returned in A 
fsm3b:
	lda square1_hi,y
fsm4b:
	sbc square2_hi,y
;; add AA+bb and capture its carry to byte3
	clc
_fbb:
	adc #0
	bcc core_math_u7
	inx
core_math_u7:
;; sign fixup : subtract T2 (16bit) in case T1 is negative
	ldy T1
	bpl core_math_u8
	sec
	sbc T2
	tay
	txa
	sbc T2+1
	tax
	tya
core_math_u8:
;;  24 bit result held in X:A:PRODUCT
; sign extend and store to sreg+1:sreg:X:A
	ldy #0
	cpx #$80
	bcc core_math_u9
	dey
core_math_u9:
	sty sreg+1
	stx sreg
	tax
	lda PRODUCT
	rts

_generateMulTab:

	ldx #$00
	txa
	!byte $c9
lb1:
	tya
	adc #$00
ml1:
	sta multabhi,x
	tay
	cmp #$40
	txa
	ror
ml9:
	adc #$00
	sta ml9+1
	inx
ml0:
	sta multablo,x
	bne lb1
	inc ml0+2
	inc ml1+2
	clc
	iny
	bne lb1

	ldx #$00
	ldy #$ff
core_math_u10:
	lda multabhi+1,x
	sta multab2hi+$100,x
	lda multabhi,x
	sta multab2hi,y
	lda multablo+1,x
	sta multab2lo+$100,x
	lda multablo,x
	sta multab2lo,y
	dey
	inx
	bne core_math_u10

	rts


!segment LOWCODE2
;; 24 bit SQRT function -- this is pretty slow! 

; these are zp addresses for ptr1-4 and tmp1-4
xxxx = $a
yyyy = $d
mmmm = $10
bbbb = $13

_sqrt24:

; x <- eax
	sta xxxx
	stx xxxx+1
	lda sreg
	sta xxxx+2

; mmmm = 0x100000
; yyyy = 0
	lda #0
	ldx #4
core_math_u11:
	sta yyyy,x
	dex
	bpl core_math_u11
	lda #$10
	sta mmmm+2

; for (i = 11; i != 0; --i)
	ldy #10

core_math__sqrt24_sqrtloop:

; b = y | m
	lda yyyy
	ora mmmm
	sta bbbb
	lda yyyy+1
	ora mmmm+1
	sta bbbb+1
	lda yyyy+2
	ora mmmm+2
	sta bbbb+2

; y >>= 1
	lsr yyyy+2
	ror yyyy+1
	ror yyyy

; b = x - b
	sec
	lda xxxx
	sbc bbbb
	sta bbbb
	lda xxxx+1
	sbc bbbb+1
	sta bbbb+1
	lda xxxx+2
	sbc bbbb+2
	sta bbbb+2

; if (b >= 0)
	bmi core_math__sqrt24_skipacc

; x = b
	lda bbbb
	sta xxxx
	lda bbbb+1
	sta xxxx+1
	lda bbbb+2
	sta xxxx+2

; y |= m
	lda yyyy
	ora mmmm
	sta yyyy
	lda yyyy+1
	ora mmmm+1
	sta yyyy+1
	lda yyyy+2
	ora mmmm+2
	sta yyyy+2

core_math__sqrt24_skipacc:

; m >>= 2
	lsr mmmm+2
	ror mmmm+1
	ror mmmm
	lsr mmmm+2
	ror mmmm+1
	ror mmmm

	dey
	bpl core_math__sqrt24_sqrtloop

; round
; if (x > y)
	sec
	lda yyyy
	sbc xxxx
	lda yyyy+1
	sbc xxxx+1

	bpl core_math__sqrt24_noround

; ++y
	inc yyyy
	bne core_math_u12
	inc yyyy+1
core_math_u12:

core_math__sqrt24_noround:

; return y
	lda yyyy
	ldx yyyy+1

	rts


;; ; these are zp addresses for ptr1-4 and tmp1-4
;; xxxx = $a
;; yyyy = $d
;; mmmm = $10
;; bbbb = $13

;; _sqrt24:

;; ; x <- eax
;; sta xxxx
;; sta bbbb 			; first round b = x-(y|m) with y=0,m=0x100000
;; stx xxxx+1
;; stx bbbb+1	                ; first round b = x-(y|m) with y=0,m=0x100000
;; lda sreg
;; sta xxxx+2
;; sec
;; sbc #$10
;; sta bbbb+2	                ; first round b = x-(y|m) with y=0,m=0x100000

;; ; mmmm = 0x100000
;; ; yyyy = 0
;; lda #0
;; sta yyyy
;; sta yyyy+1
;; sta yyyy+2
;; sta mmmm	
;; sta mmmm+1
;; lda #$10
;; sta mmmm+2

;; ; for (i = 11; i != 0; --i)
;; ldy #10				
;; lda bbbb+2			; flags right for bmi @skipacc
;; jmp @sqrtloopentry 		; first round init b,y above

;; @sqrtloop:

;; ; b = y | m
;; lda yyyy
;; ora mmmm
;; sta bbbb
;; lda yyyy+1
;; ora mmmm+1
;; sta bbbb+1
;; lda yyyy+2
;; ora mmmm+2
;; sta bbbb+2

;; ; y >>= 1
;; lsr yyyy+2
;; ror yyyy+1
;; ror yyyy

;; ; b = x - b
;; sec
;; lda xxxx
;; sbc bbbb
;; sta bbbb
;; lda xxxx+1
;; sbc bbbb+1
;; sta bbbb+1
;; lda xxxx+2
;; sbc bbbb+2
;; sta bbbb+2

;; @sqrtloopentry:
;; ; if (b >= 0)
;; bmi @skipacc

;; ; x = b
;; lda bbbb
;; sta xxxx
;; lda bbbb+1
;; sta xxxx+1
;; lda bbbb+2
;; sta xxxx+2

;; ; y |= m
;; lda yyyy
;; ora mmmm
;; sta yyyy
;; lda yyyy+1
;; ora mmmm+1
;; sta yyyy+1
;; lda yyyy+2
;; ora mmmm+2
;; sta yyyy+2

;; @skipacc:

;; ; m >>= 2
;; lsr mmmm+2
;; ror mmmm+1
;; ror mmmm
;; lsr mmmm+2
;; ror mmmm+1
;; ror mmmm

;; dey
;; bpl @sqrtloop

;; ; round
;; ; if (x > y)
;; sec
;; lda yyyy
;; sbc xxxx
;; lda yyyy+1
;; sbc xxxx+1

;; bpl @noround

;; ; ++y
;; inc yyyy
;; bne :+
;; inc yyyy+1
;; :

;; @noround:

;; ; return y
;; lda yyyy
;; ldx yyyy+1

;; rts



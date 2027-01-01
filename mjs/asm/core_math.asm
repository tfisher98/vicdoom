; HAND-EDITED: the math tables are generators (!gen) and the multiply-table routine is an !ifopt; translate-all.mjs does not regenerate this file
; core_math  (translated from core_math.s by ca65tr.mjs)
; exports: log2 exp2 _div88 _div128over _transformxy _transformx _leftShift4ThenDiv _getObjectTexIndex _setCameraAngle _get_sin _get_cos _getSinOf _getCosOf _generateMulTab _fastMultiplySetup8x8 _fastMultiply8x8 _fastMultiplySetup16x8 _fastMultiply16x8 _fastMultiplySetup16x8e24 _fastMultiply16x8e24 _sqrt24
; imports: sp sreg tmple tmps tmp savex angle cosa sina cameraX cameraY T1 T2 PRODUCT xToTransform yToTransform

;; cc65 zeropage

;; zeropage used locally -- candidate for consolidation

;; zeropage used externally

!segment LUTS

log2tab:

	!gen log2tab

exp2tab:

	!gen exp2tab

sintab:

	!gen sintab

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

;;;  optimized version : average 55 cycles (log2(0) = $f000: the test costs 6 cycles on the path of 1 <= x < 128, none on the others)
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
	beq log2_shiftup1
log2_finishedshifting:
	ldy tmple
	lda log2tab,y
	rts
log2_shiftup1:	; x < 128 (A = 0): only x = 0 has nothing left in tmple; its loop would never end, log2(0) = -16.0 ($f000): below the log of every 8.8 value
	ldy tmple
	bne log2_shiftup2
	ldx #$f0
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
	lax _div88_args+1
	lda _div88_args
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
!ifopt HALFRES=1
	clc
	adc #$52	; HALFRES: a wall at the plane is 4 times as tall as the view (the original's), 320 rows for 80: h = 40960 / y = 1.25 * 32768 / y
	tay
	txa
	adc #$00
	tax
	tya
	jsr exp2
	cpx #$00
	bne _div128over_sat
	rts
_div128over_sat:
	ldx #0
	lda #$ff
	rts
!else
!ifopt TALL=1
	jsr exp2	; the view is twice the size: twice the height, saturating at 255 (the columns take it as a byte)
	asl
	tay
	txa
	rol
	bcs _div128over_sat
	bne _div128over_sat
	tya
	ldx #0
	rts
_div128over_sat:
	ldx #0
	lda #$ff
	rts
!else
	jmp exp2
!endif
!endif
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

	lax _transformxy_args+1
	lda _transformxy_args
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

	rts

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
!ifopt HALFRES=1
	sec
	sbc #$52	; HALFRES: K = 40 = 32 * 1.25 columns per x / y: log2 1.25 = 0.3219, $52 of the 8.8
	sta tmp
	txa
	sbc #$00
	clc
	adc #(8-5)
!else
	sta tmp
	txa
	clc
!ifopt SLOPE64=1
	adc #(8-5)	; compensate for 8.8 assumption in log and exp, and right shift denom (the view is twice as wide: shift by 5)
!else
	adc #(8-4)	; compensate for 8.8 assumption in log and exp, and right shift denom
!endif
!endif
	sta tmp+1

	ldx tmp2	; p
	lda tmp1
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
!ifopt SLOPE64=1
; a quotient of 2^15 and over (a vertex near the camera plane, far to the side) would wrap into the other sign: a vertex at y=2, x=-2738 came out at +63 and the walls of its sector vanished.
; Saturate at $7fff instead (the caller clamps to the char range anyway). The original's shift of 4 has the same hole at a ratio of 2048.
	cpx #7	; exp2 returns 2^(v+8): v >= 7 is 2^15 and over
	bcc _leftShift4ThenDiv_ok
	cpx #$80
	bcs _leftShift4ThenDiv_ok
	lda #$ff
	ldx #$7f
	bne _leftShift4ThenDiv_sat
_leftShift4ThenDiv_ok:
	jsr exp2
_leftShift4ThenDiv_sat:
!else
	jsr exp2
!endif

	ldy tmps
	cpy #0
	bpl _leftShift4ThenDiv_pwaspos

!ifopt HALFRES=1
	eor #$FF	; floor: -m - 1, the one's complement
	tay
	txa
	eor #$FF
	tax
	tya
!else
	clc
	eor #$FF
	adc #1
	tay
	txa
	eor #$FF
	adc #0
	tax
	tya
!endif

_leftShift4ThenDiv_pwaspos:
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
	rts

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
!ifopt HALFRES=1
	sbc #5	; (the argument is the whole width, not the half: log2(W / 2) = log2(W) - 1)
!else
	sbc #6
!endif
	sta tmp+1

; take log of w
	lax _getObjectTexIndex_args+1
	lda _getObjectTexIndex_args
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
!ifopt MULTAB=static
	!gen square1lo
!else
	!fill $200, 0
!endif
multabhi:
square1_hi:
!ifopt MULTAB=static
	!gen square1hi
!else
	!fill $200, 0
!endif
multab2lo:
square2_lo:
!ifopt MULTAB=static
	!gen square2lo
!else
	!fill $200, 0
!endif
multab2hi:
square2_hi:
!ifopt MULTAB=static
	!gen square2hi
!else
	!fill $200, 0
!endif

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
!ifopt MULTAB=static
	rts		; MULTAB=static: the four tables are built into HILUTS at build time (mjs/generators/math.mjs); nothing to do at run time
!else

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
!endif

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

!segment BSS
; _div88: its arguments (the image of the stack frame it used to have; the last argument first). A procedure: not recursive, not run from an interrupt.
_div88_args:
	!fill 2, $00

!segment BSS
; _getObjectTexIndex: its arguments (the image of the stack frame it used to have; the last argument first). A procedure: not recursive, not run from an interrupt.
_getObjectTexIndex_args:
	!fill 2, $00

!segment BSS
; _transformxy: its arguments (the image of the stack frame it used to have; the last argument first). A procedure: not recursive, not run from an interrupt.
_transformxy_args:
	!fill 2, $00
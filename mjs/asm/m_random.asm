; m_random  (translated from m_random.s by ca65tr.mjs)
; exports: _P_Random
; imports: (none)

;-----------------------------------------------------------------------------
;
; DESCRIPTION:
;	Random number LUT.
;  Note: table is taken from the DOOM source code :)
;
;-----------------------------------------------------------------------------

;
; M_Random
; Returns a 0-255 number
;



!segment LOWCODE

prnd:
	!byte 0

_P_Random:
; R = (65*R + 73)%256
	lda prnd
	asl
	asl
	asl
	asl
	asl
	clc
	adc prnd
	adc #169
	sta prnd
	rts



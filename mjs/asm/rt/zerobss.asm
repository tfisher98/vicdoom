; HAND-EDITED: symbolic BSS bounds and the layout engine hook; rtgen.mjs does not regenerate this file
; zerobss  (cc65 runtime library module zerobss.o; disassembled from the original build by rtgen.mjs -- no source exists here; then made symbolic by hand)
;
; Clears the BSS: __BSS_RUN__ .. +__BSS_SIZE__, which link.mjs defines from the layout (the original had the numbers $9488 and $02b0 in it).
; The final rts is the layout engine's hook: when it has moved variables out of the BSS into zero page it makes this `jmp zpinit`, which clears them too.

!segment INIT
zerobss:
!ifopt MERGE=1
	jsr copyimg	; the merged files (stackcode, sluts, lowcode, hicode) ride in the main image where the BSS and the multiply tables go: copy them out before either is touched
!endif
	lda #<__BSS_RUN__
	sta ptr1
	lda #>__BSS_RUN__
	sta ptr1+1
	lda #$00
	tay
zerobss_L1:
	ldx #>__BSS_SIZE__
	beq zerobss_L3
zerobss_L2:
	sta (ptr1),y
	iny
	bne zerobss_L2
	inc ptr1+1
	dex
	bne zerobss_L2
zerobss_L3:
	cpy #<__BSS_SIZE__
	beq zerobss_L4
	sta (ptr1),y
	iny
	bne zerobss_L3
zerobss_L4:
	rts	;@zpinit

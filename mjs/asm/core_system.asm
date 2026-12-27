; core_system  (translated from core_system.s by ca65tr.mjs)
; exports: _scan_keyboard _clear_keyboard_buffer _get_key_count _load_bank _load_file _waitForRaster _install_nmi_handler updateInput _readInput _getControlKeys _getNumKeys
; imports: sp sreg KEY_COUNT keys ctrlKeys numkeys

!segment CODE





!segment LOWCODE2

; "a key was pressed": the text screens only ask whether a key has gone down since the last clear (KEY_COUNT <> 0), never which one. All the columns (and the C128's extra lines) are selected and
; the rows read; KEY_COUNT = 1 on the change from no key to a key down, so a key held from before does not count until it is let go and pressed again. The direction registers are the ones
; updateInput sets (columns out on $dc01, rows in on $dc00); the IRQ's updateInput also selects columns, so the scan is not interrupted. Clobbers A, X; Y kept.
_scan_keyboard:	; .proc _scan_keyboard
	php
	sei
	lda #$00
	sta $dc02
	ldx #$ff
	stx $dc03
	sta $dc01	; every column
	lda #$f8
	sta $d02f	; the extra lines K0-K2 (numeric pad, cursor keys, ...)
	lda $dc00
	stx $d02f
	stx $dc01
	cmp #$ff
	beq scan_keyboard_up
	lda keyHeld
	bne scan_keyboard_done
	lda #$01
	sta KEY_COUNT	; $d0
	sta keyHeld
	bne scan_keyboard_done
scan_keyboard_up:
	lda #$00
	sta keyHeld
scan_keyboard_done:
	plp
	rts
keyHeld:
	!byte 0
			; .endproc

; the count to 0, and a key that is down now does not count until it is let go (A, X clobbered)
_clear_keyboard_buffer:	; .proc _clear_keyboard_buffer
	jsr _scan_keyboard
	lda #0
	sta KEY_COUNT	; $d0
	rts
			; .endproc

_get_key_count:	; .proc _get_key_count
	lda KEY_COUNT	; $d0
	rts
			; .endproc

; A - bank to load into (0 = bank0 ram; 1 = bank1 ram)
_load_bank:	; .proc _load_bank
!ifopt HALFRES=1
	pha
	jsr kernal_mode
	pla
!endif
; SETBNK : A = i/o bank (0-15); X = filename bank (0-15)
; updates ZP values C6, C7 for bank info
	ldx #0	; FNBANK
	jmp SETBNK
			; .endproc

!ifopt HALFRES=1
; every KERNAL call is made in the KERNAL mode: the game mode (the quadrant display's, no ROM, IRQ by the hardware vector) is left first. The loads were once made at the end of a level with the raster
; IRQ chain running, which wrote $dd00 over the serial bus bits (a hang). A, X, Y are clobbered when the game mode was on
kernal_mode:
	bit cqActive
	bpl kernal_mode_ok
	jmp _cq_leave
kernal_mode_ok:
	rts
!endif

; params: filename, length of filename
; A - length of fname
; TOS - fname
_load_file:	; .proc _load_file
!ifopt HALFRES=1
	pha
	jsr kernal_mode
	pla
!endif
	pha
	lax _load_file_args
	lda _load_file_args+1
	tay	; y contains high byte
	pla

	jsr SETNAM	; $FFBD
	lda #1
	ldx #8	; default to device 8
	ldy #1	; 1 means: load to address stored in file
	jsr SETLFS	; $FFBA

	lda #$00	; $00 means: load to memory (not verify)
	jsr LOAD	; $FFD5

	rts
			; .endproc

!segment LOWCODE2

nmi_handler:	; .proc nmi_handler
	rti
			; .endproc

_install_nmi_handler:	; .proc _install_nmi_handler
	sei
	lda #<nmi_handler
	sta $318
	lda #>nmi_handler
	sta $319
	cli
	rts
			; .endproc

vicraster = $d012

!segment CODE
_waitForRaster:	; .proc _waitForRaster
	tay
_waitForRaster_top_loop:
core_system_u1:
	lda vicraster
	cmp #16
	bpl core_system_u1
core_system_u2:
	lda vicraster
	cmp #16
	bmi core_system_u2
	dey
	bne _waitForRaster_top_loop
	rts
			; .endproc

!segment STACKCODE

; bits reversed from normal understanding
; so lowest at the left
; -AD-JL--
;   -W--I---  <<2 (shift left because of reversal)
;-S------     >>1
;    ----K--- <<3
;=
; SADWJLIK
;
; <ctr>  -   -  -  -  -  -   -     >>1
; <esc>  -   -  -  -  -  - <ret>
;= 
; <esc><ctr> -  -  -  -  - <ret>  

; sometime soon I'm going to have to make a zero page map!
;  put this on the zero page to speed up the interrupt
framesToNextUpdate:
	!byte 3
storedKeys:
	!byte 0
storedCtrlKeys:
	!byte 0
storedNumKeys:
	!byte 0
somethingToRead:
	!byte 0

updateInput:	; .proc updateInput
; although, really I should only read the keys every third or so interrupt for speed
	dec framesToNextUpdate
	bne updateInput_read
	rts
updateInput_read:
	lda #3
	sta framesToNextUpdate
	sta somethingToRead

;; direction registers : 1 is read/write
;; note following vic20 code we treat rows/columns opposite to C128 kernal code
	lda #$00
	sta $dc02
	lda #$ff
	sta $dc03

; query the keyboard line containing (VIC) <Ctrl>ADGJL;<Right>
; query the keyboard line containing (c128) <Right>ADGJL;<Ctrl>
	lda #$fb
	sta $dc01
	lda $dc00
	eor #$ff
	tax
	and #$36	; get ADJL
	ora keys
	sta keys
	txa
	lsr
	and #$40	; ctrl is #$80; shifted right to bit 6
	ora ctrlKeys
	sta ctrlKeys

; query the keyboard line containing (VIC) <Left>WRYIP*<Ret>
; query the keyboard line containing (c128) <Ret>WRYIP*<ESC>  
	lda #$fd
	sta $dc01
	lda $dc00
	eor #$ff
	tax
	asl
	asl
	and #$48	; get WI
	ora keys
	sta keys
	txa
	and #$81	; <ESC> bit 7; <Ret> bit 1
	ora ctrlKeys
	sta ctrlKeys

; query the keyboard line containing (VIC) <CBM>SFHK:=<F3>
; query the keyboard line containing (c128) <F3>SFHK:=<CBM>  
	lda #$df
	sta $dc01
	lda $dc00
	eor #$ff
	tax
	lsr
	and #$01	; get S in low bit
	ora keys
	sta keys
	txa
	asl
	asl
	asl
	and #$80	; get K in high bit
	ora keys
	sta keys

; query the keyboard line containing (c128) <F7>4680-<Clr>2
	ldy #$F7
	sty $dc01
	lda $dc00
	lsr
	ora #%10111110	; ~(-2----4)
	tax
; query the keyboard line containing (c128) <Del>3579+<GBP>1
	ldy #$fe
	sty $dc01
	lda $dc00
	ora #%01111001	; ~(1----53-)
	axs #$0	; x=~(12---534)
	txa
	eor #$ff
	ora numkeys
	sta numkeys

	rts
			; .endproc

!segment CODE

_readInput:	; .proc _readInput
	lda somethingToRead
	beq _readInput_end

	ldx #0
; keep the copy and clear as close as possible
; so there's less chance of losing a keypress
; even though we're reading key holds, not presses
	lda ctrlKeys
	stx ctrlKeys
	sta storedCtrlKeys
	lda keys
	stx keys
	sta storedKeys
	lda numkeys
	stx numkeys
	sta storedNumKeys

	stx somethingToRead

_readInput_end:
	lda storedKeys
	rts
			; .endproc

_getControlKeys:	; .proc _getControlKeys
	lda storedCtrlKeys
	rts
			; .endproc

_getNumKeys:	; .proc _getNumKeys
	lda storedNumKeys
	rts
			; .endproc



!segment BSS
; _load_file: its arguments (the image of the stack frame it used to have; the last argument first). A procedure: not recursive, not run from an interrupt.
_load_file_args:
	!fill 2, $00
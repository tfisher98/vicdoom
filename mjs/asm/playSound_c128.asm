; playSound_c128  (translated from playsound_c128.s by ca65tr.mjs)
; exports: _playSoundInitialize _playSound _getEffectsVolume _setEffectsVolume _getMusicVolume _setMusicVolume _getTickCount _setTickCount _resetMapTime _pauseMapTimer _playMapTimer _getMapTime _startMusic _stopMusic
; imports: soundTable updateInput



irqVector = $314
irqContinue = $ff33
;; $fa65 ; normal c128 $314 vector : does basic spr move, screen split, etc
;; $ff33 ; interrupt exit point


; format of a song is
; [statusByte [note]]+ $ff
; status byte is [on/off:1][voice:2][timeToNextEvent:5]

!segment MUSIC

; ---- begin include e1m1mus.s
startOfSong:
	!byte $02, $10, $84, $07, $10, $20, $10, $86, $a0, $01, $10, $85, $07, $10, $20, $0e, $85, $a0, $01, $10, $85, $07, $10, $80, $26, $0c, $00, $10, $a1, $84
	!byte $07, $10, $20, $0a, $86, $00, $10, $a2, $84, $07, $10, $27, $0b, $a0, $24, $0c, $80, $a0, $01, $10, $85, $07, $10, $21, $10, $85, $00, $10, $a1, $85
	!byte $07, $10, $20, $0e, $86, $00, $10, $a0, $85, $07, $10, $80, $25, $0c, $a0, $02, $10, $84, $08, $10, $3f, $0a, $26, $0a, $80, $00, $10, $a1, $84, $07, $10
	!byte $23, $10, $83, $00, $10, $a1, $85, $07, $10, $20, $0e, $86, $00, $10, $a1, $84, $07, $10, $20, $0c, $86, $00, $10, $a1, $84, $07, $10, $20, $0a, $86
	!byte $01, $10, $a0, $85, $07, $10, $27, $0b, $a0, $22, $0c, $83, $00, $10, $a1, $84, $07, $10, $25, $10, $81, $00, $10, $a1, $85, $07, $10, $21, $0e, $85
	!byte $00, $10, $a0, $85, $07, $10, $80, $26, $0c, $02, $10, $80, $a3, $08, $10, $3f, $0a, $26, $0a, $80, $00, $10, $a0, $85, $07, $10, $20, $10, $86, $00, $10
	!byte $a1, $84, $08, $10, $20, $0e, $85, $a0, $01, $10, $85, $07, $10, $80, $26, $0c, $00, $10, $a1, $84, $07, $10, $20, $0a, $86, $00, $10, $a2, $84
	!byte $07, $10, $27, $0b, $a0, $23, $0c, $81, $a0, $00, $10, $86, $07, $10, $21, $10, $85, $00, $10, $a1, $85, $07, $10, $20, $0e, $86, $00, $10, $a0, $85
	!byte $07, $10, $80, $25, $0c, $a0, $02, $10, $84, $08, $10, $3f, $0a, $26, $0a, $80, $00, $10, $a1, $84, $07, $10, $23, $10, $83, $00, $10, $a1, $84, $07, $10
	!byte $21, $0e, $86, $00, $10, $a1, $84, $07, $10, $20, $0c, $86, $00, $10, $a1, $84, $07, $10, $20, $0a, $86, $01, $10, $a0, $85, $07, $10, $27, $0b, $a0
	!byte $22, $0c, $83, $00, $10, $a1, $84, $07, $10, $25, $10, $81, $00, $10, $a1, $85, $07, $10, $21, $0e, $85, $00, $10, $a0, $85, $03, $10, $83, $43, $12
	!byte $c0, $42, $10, $c0, $42, $0f, $c0, $42, $12, $c0, $42, $15, $c0, $42, $13, $c0, $42, $12, $c0, $43, $0f, $c0, $41, $12, $c0, $43, $13, $c0, $42, $15
	!byte $c0, $42, $17, $c0, $42, $15, $c0, $42, $13, $c0, $42, $12, $c0, $42, $0f, $00, $10, $c0, $85, $07, $10, $20, $10, $86, $00, $10, $a1, $84, $07, $10
	!byte $21, $0e, $85, $a0, $01, $10, $85, $07, $10, $80, $26, $0c, $00, $10, $a1, $84, $07, $10, $20, $0a, $86, $00, $10, $a2, $84, $07, $10, $27, $0b, $a0
	!byte $23, $0c, $81, $a0, $00, $10, $86, $07, $10, $21, $10, $85, $00, $10, $a1, $85, $07, $10, $80, $26, $0e, $00, $10, $a0, $85, $07, $10, $80, $25, $0c
	!byte $a0, $02, $10, $84, $07, $10, $3f, $0a, $27, $0a, $80, $00, $10, $a1, $84, $07, $10, $23, $10, $83, $00, $10, $a1, $84, $07, $10, $21, $0e, $86, $00, $10
	!byte $a1, $84, $07, $10, $20, $0c, $86, $00, $10, $a1, $84, $07, $10, $20, $0a, $86, $00, $10, $a1, $85, $07, $10, $27, $0b, $a0, $22, $0c, $83, $00, $10
	!byte $a1, $84, $07, $10, $25, $10, $81, $00, $10, $a1, $85, $07, $10, $21, $0e, $85, $00, $10, $a0, $85, $03, $10, $83, $43, $17, $c0, $42, $13, $c0
	!byte $42, $10, $c0, $42, $13, $c0, $42, $17, $c0, $42, $13, $c0, $42, $17, $c0, $42, $1c, $c0, $42, $17, $c0, $42, $13, $c0, $43, $17, $c0, $42, $13, $c0
	!byte $42, $17, $c0, $42, $1c, $c0, $42, $1f, $c0, $42, $23, $00, $15, $c0, $85, $07, $15, $20, $15, $86, $00, $15, $a1, $84, $07, $15, $21, $13, $85, $a0
	!byte $01, $15, $85, $07, $15, $80, $26, $11, $00, $15, $a1, $84, $07, $15, $20, $0f, $86, $00, $15, $a2, $84, $07, $15, $26, $10, $a0, $24, $11, $81, $a0
	!byte $00, $15, $86, $07, $15, $21, $15, $85, $00, $15, $a1, $85, $07, $15, $80, $25, $13, $a0, $01, $15, $85, $07, $15, $80, $25, $11, $a0, $02, $15, $84
	!byte $07, $15, $3f, $0f, $27, $0f, $80, $00, $15, $a1, $84, $07, $15, $23, $15, $83, $00, $15, $a1, $84, $07, $15, $21, $13, $86, $00, $15, $a1, $84, $07, $15
	!byte $20, $11, $86, $00, $15, $a1, $84, $07, $15, $20, $0f, $86, $00, $15, $a1, $85, $07, $15, $27, $10, $a0, $22, $11, $83, $00, $15, $a1, $84, $07, $15
	!byte $25, $15, $81, $00, $15, $a1, $84, $08, $15, $21, $13, $85, $00, $15, $a0, $85, $03, $15, $83, $43, $10, $c0, $42, $0e, $c0, $42, $0c, $c0, $42, $10
	!byte $c0, $42, $0c, $c0, $42, $09, $c0, $42, $0c, $c0, $42, $10, $c0, $42, $15, $c0, $42, $10, $c0, $43, $0c, $c0, $41, $10, $c0, $43, $0c, $c0, $41, $10
	!byte $c0, $43, $0c, $c0, $42, $09, $00, $10, $c0
	!byte $ff

; ---- end include

!segment LOWCODE

mapTimeJiffies:
	!byte 0
mapTimeSeconds:
	!byte 0, 0
mapTimerOn:
	!byte 0

timeToNextEvent:
	!byte 0
noteInVoice:
	!byte $ff, $ff, $ff, $ff
songIndex = $32
noteTable:
	!byte 131, 140, 145, 151, 158, 161, 166, 173, 178, 181, 185, 189
	!byte 192, 197, 200, 203, 206, 208, 211, 214, 216, 218, 220, 222
	!byte 224, 226, 227, 229, 231, 232, 233, 234, 235, 237, 237, 239
noteTable2:
	!byte 131, 140, 145, 151, 158, 162, 167, 174, 178, 182, 186, 190
	!byte 195, 197, 200, 203, 207, 209, 212, 214, 216, 219, 221, 223
	!byte 224, 226, 228, 229, 231, 232, 233, 235, 236, 237, 238, 239

soundPriorities:
; claw, dmpain, doropn, dorcls, itemup, oof
	!byte 2, 2, 1, 1, 1, 2
; gurgle, pistol, plpain, popain, sgcock, sgtdth
	!byte 0, 2, 2, 2, 2, 2
; shotgn, stnmov, sawidl, sawful, sawhit, punch
	!byte 2, 0, 0, 1, 2, 2

playSound_c128__soundPointer = $30
soundIndex:
	!byte $ff
soundPriority:
	!byte 0
soundCount:
	!byte 0
soundMax:
	!byte 0
effectsVolume:
	!byte $a
musicVolume:
	!byte $1
tickCount:
	!byte 0
musicPlaying:
	!byte 0
tempVol:
	!byte 0

playSoundIrq:	; .proc playSoundIrq

; check this came from timer 1
;; bit $912d
;; bmi :+
;; jmp end
;; :

	jsr updateInput
	inc tickCount

; update the map timer
	lda mapTimerOn
	beq playSound_c128_u1
	inc mapTimeJiffies
	lda mapTimeJiffies
	cmp #60
	bne playSound_c128_u1
	lda #0
	sta mapTimeJiffies
	inc mapTimeSeconds
	bne playSound_c128_u1
	inc mapTimeSeconds+1
playSound_c128_u1:

; check we're playing a sound
	lda soundIndex
	cmp #$ff
	beq playSoundIrq_playMusic

	ldx effectsVolume
	stx tempVol
	cmp #14	; sawidl
	bne playSound_c128_u2
	lsr tempVol
	lsr tempVol
playSound_c128_u2:

; turn off music
	lda #0
;; sta $900a
;; sta $900b
;; sta $900c

; turn up volume a bit
;; lda $900e
;; and #$f0
;; ora tempVol
;; sta $900e

; play next sample
	inc soundCount
	ldy soundCount
	cpy soundMax
	beq playSoundIrq_stopPlaying
	lda (playSound_c128__soundPointer),y
; scale the sample back from 0..15
	asl
	asl
	asl
	adc #127
;; sta $900d

	jmp playSoundIrq_end

playSoundIrq_stopPlaying:
	lda #127
;; sta $900d

	lda #$ff
	sta soundIndex
	lda #0
	sta soundPriority

; set to music volume
;; lda $900e
;; and #$f0
;; ora musicVolume
;; sta $900e

	jmp playSoundIrq_end

playSoundIrq_playMusic:

	lda musicPlaying
	beq playSoundIrq_end

	dec timeToNextEvent
	beq playSoundIrq_nextEvent

; switch between notes

	lda timeToNextEvent
	and #1
	bne playSoundIrq_odd

; even
	ldx #3
playSoundIrq_loop:
	lda noteInVoice,x
	bmi playSoundIrq_loop_next
	tay
	lda noteTable,y
;; sta $900a,x
playSoundIrq_loop_next:
	dex
	bpl playSoundIrq_loop

	bmi playSoundIrq_end

playSoundIrq_odd:
	ldx #3
playSoundIrq_loop2:
	lda noteInVoice,x
	bmi playSoundIrq_loop2_next
	tay
	lda noteTable2,y
;; sta $900a,x
playSoundIrq_loop2_next:
	dex
	bpl playSoundIrq_loop2

playSoundIrq_end:
!ifopt HALFRES=1
	rts	; HALFRES: a subroutine of the display's raster IRQ (charhalf.asm cqIrq, once a frame); playSoundIrqV is the handler by itself
playSoundIrqV:
	jsr playSoundIrq
	asl $D019	; ack vic interrupts
	jmp irqContinue
!else
	asl $D019	; ack vic interrupts
	jmp irqContinue
!endif

playSoundIrq_nextEvent:

	ldy #0
	lda (songIndex),y
	cmp #$ff
	beq playSoundIrq_restart

; status byte [on/off:1][voice:2][timeToNextEvent:5]
	pha
	and #$1f
	clc
	adc #1
	sta timeToNextEvent
	pla
	pha
	rol
	rol
	rol
	rol
	and #$03
	tax
	pla
	cmp #0
	bpl playSoundIrq_turnOn

; turn off
	lda #0
;; sta $900a,x
	lda #$ff
	sta noteInVoice,x

; increment songIndex
	inc songIndex
	bne playSoundIrq_end
	inc songIndex+1
	jmp playSoundIrq_end

playSoundIrq_restart:

	lda #<startOfSong
	sta songIndex
	lda #>startOfSong
	sta songIndex+1
	lda #1
	sta timeToNextEvent

	jmp playSoundIrq_end

playSoundIrq_turnOn:

	ldy #1
	lda (songIndex),y
	sta noteInVoice,x
	tay
	lda noteTable,y
;; sta $900a,x

; make sure to set the volume
;; lda $900e
;; and #$f0
;; ora musicVolume
;; sta $900e

	lda songIndex
	clc
	adc #2
	sta songIndex
	lda songIndex+1
	adc #0
	sta songIndex+1

	jmp playSoundIrq_end

			; .endproc

_playSound:	; .proc _playSound

	tax
	lda soundPriorities,x
	cmp soundPriority
	bcc playSound_c128_u3

	sta soundPriority

	txa
	asl
	tay
; first stop the old sound
	lda #$ff
	sta soundIndex
; then set up the pointer to the data
	lda soundTable,y
	sta playSound_c128__soundPointer
	lda soundTable+1,y
	sta playSound_c128__soundPointer+1
; then the counters
	ldy #0
	lda (playSound_c128__soundPointer),y
	tay
	iny
	sty soundMax
	lda #0
	sta soundCount

; start the new sound playing
	stx soundIndex
playSound_c128_u3:
	rts

			; .endproc

resetMusic:

	lda #$ff
	sta soundIndex

	lda #<startOfSong
	sta songIndex
	lda #>startOfSong
	sta songIndex+1
	lda #1
	sta timeToNextEvent

; turn off all channels
	lda #0
;; sta $900a
;; sta $900b
;; sta $900c
;; sta $900d

; set music volume
;; lda $900e
;; and #$f0
;; ora musicVolume
;; sta $900e

; clear current notes
	lda #255
	ldx #3
playSound_c128_u4:
	sta noteInVoice,x
	dex
	bpl playSound_c128_u4

	rts

_playSoundInitialize:	; .proc _playSoundInitialize

	sei
; insert into chain
!ifopt HALFRES=1
	lda #<playSoundIrqV
	ldx #>playSoundIrqV
!else
	lda #<playSoundIrq
	ldx #>playSoundIrq
!endif
	sta irqVector
	stx irqVector+1

	jsr resetMusic
	cli
	rts

			; .endproc

_startMusic:
	sei
	lda #1
	sta musicPlaying
	jsr resetMusic
	cli
	rts

_stopMusic:
	sei
	lda #0
	sta musicPlaying
	jsr resetMusic
	cli
	rts

_getEffectsVolume:
	lda effectsVolume
	rts

_setEffectsVolume:
	sta effectsVolume
	rts

_getMusicVolume:
	lda musicVolume
	rts

_setMusicVolume:
	sta musicVolume
	rts

_getTickCount:
	lda tickCount
	rts

_setTickCount:
	lda #0
	sta tickCount
	rts

_resetMapTime:
	lda #0
	sta mapTimeJiffies
	sta mapTimeSeconds
	sta mapTimeSeconds+1
	rts

_getMapTime:
	lda mapTimeSeconds
	ldx mapTimeSeconds+1
	rts

_pauseMapTimer:
	lda #0
	sta mapTimerOn
	rts

_playMapTimer:
	lda #1
	sta mapTimerOn
	rts


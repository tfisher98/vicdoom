; enemy  (translated from enemy.s by ca65tr.mjs)
; exports: _P_ApproxDistance _setMobjIndex _mobjAllocated _setMobjAllocated _mobjMovedir _setMobjMovedir _mobjFlags _setMobjFlags _removeMobjFlags _addMobjFlags _testMobjFlags _mobjReactiontime _setMobjReactiontime _decMobjReactiontime _mobjMovecount _setMobjMovecount _decMobjMovecount _incMobjMovecount _mobjHealth _setMobjHealth _mobjInfoType _setMobjInfoType _mobjStateIndex _setMobjStateIndex _mobjTimeout _setMobjTimeout _setMobjCurrentType _getMobjSpeed _getMobjPainChance _getMobjSpawnHealth _getMobjChaseState _getMobjPainState _getMobjMeleeState _getMobjShootState _getMobjDeathState _getMobjDeathSound _isPickup _texFrameTexture _texFrameSolid _texFrameWidthScale _texFrameStartY _texFrameHeight _texFrameStartX _texFrameWidth
; imports: sp tmp1 tmp2 tmp3 tmp4

!segment LOWCODE

;
; the distance of an object from the player, and P_ApproxDistance: an estimation of a distance (not exact)
;

_objectDistanceFromPlayer:
; Y - an object: A - its approximate distance from the player (the object's position minus his); tmp1 - tmp4, X, Y clobbered
	lda objXlo,y
	sec
	sbc _playerx
	sta tmp1
	lda objXhi,y
	sbc _playerx+1
	sta tmp2
	lda objYlo,y
	sec
	sbc _playery
	sta tmp3
	lda objYhi,y
	sbc _playery+1
	sta tmp4

_P_ApproxDistance:
; dx in tmp1 (low), tmp2 (high), dy in tmp3, tmp4 (signed 16 bit): A - max(|dx|, |dy|) + min / 2, in units of 256 (the sum of the two high bytes, rounded by the low); tmp1 - tmp4, X, Y clobbered
; (the absolute value is the complement of a negative number: one less)
	lda tmp2
	bpl enemy_u1
	lda tmp1
	eor #$ff
	sta tmp1
	lda tmp2
	eor #$ff
	sta tmp2
enemy_u1:
	lda tmp4
	bpl enemy_u2
	lda tmp3
	eor #$ff
	sta tmp3
	lda tmp4
	eor #$ff
	sta tmp4
enemy_u2:
; the smaller is halved: dx > dy: dx + dy / 2, dx < dy: dx / 2 + dy (compared by the high bytes)
	lda tmp2
	cmp tmp4
	bcs enemy_halfY
	lsr tmp2
	ror tmp1
	jmp enemy_u3
enemy_halfY:
	lsr tmp4
	ror tmp3
enemy_u3:
; the sum, rounded
	clc
	lda tmp1
	adc tmp3
	tay
	lda tmp2
	adc tmp4
	cpy #$80
	adc #$00
	rts

!segment CODE

; states are specific to enemy types
STATE_POSCHASE = 0
STATE_POSPAIN = 1
STATE_POSSHOOT = 2
STATE_POSFALL = 3
STATE_IMPCHASE = 4
STATE_IMPPAIN = 5
STATE_IMPCLAW = 6
STATE_IMPMISSILE = 7
STATE_IMPFALL = 8
STATE_DMNCHASE = 9
STATE_DMNPAIN = 10
STATE_DMNBITE = 11
STATE_DMNFALL = 12
STATE_CACCHASE = 13
STATE_CACPAIN = 14
STATE_CACBITE = 15
STATE_CACMISSILE = 16
STATE_CACFALL = 17
STATE_IMPSHOTFLY = 18

SOUND_DMPAIN = 1
SOUND_PLPAIN = 8
SOUND_POPAIN = 9
SOUND_SGTDTH = 11

mobjSpeed:
	!byte 3, 4, 6, 5
mobjPainChance:
	!byte 2, 3, 4, 5
mobjSpawnHealth:
	!byte 10, 20, 20, 99

mobjChaseState:
	!byte STATE_POSCHASE, STATE_IMPCHASE, STATE_DMNCHASE, STATE_CACCHASE
mobjPainState:
	!byte STATE_POSPAIN, STATE_IMPPAIN, STATE_DMNPAIN, STATE_CACPAIN
mobjMeleeState:
	!byte $ff, STATE_IMPCLAW, STATE_DMNBITE, STATE_CACBITE
mobjShootState:
	!byte STATE_POSSHOOT, STATE_IMPMISSILE, $ff, STATE_CACMISSILE
mobjDeathState:
	!byte STATE_POSFALL, STATE_IMPFALL, STATE_DMNFALL, STATE_CACFALL
mobjDeathSound:
	!byte SOUND_SGTDTH, SOUND_PLPAIN, SOUND_DMPAIN, SOUND_POPAIN

mobjType:
	!byte 0

mobjAllocated:
	!fill 21, 0
mobjMovedir:
	!fill 21, 0
mobjFlags:
	!fill 21, 0
mobjReactiontime:
	!fill 21, 0
mobjMovecount:
	!fill 21, 0
mobjHealth:
	!fill 21, 0
mobjInfoType:
	!fill 21, 0
mobjStateIndex:
	!fill 21, 0
mobjTimeout:
	!fill 21, 0

mobjIndex:
	!byte 0

_setMobjAllocated:
	ldx mobjIndex
	sta mobjAllocated,x
	rts

_mobjFlags:
	ldx mobjIndex
	lda mobjFlags,x
	ldx #0
	rts

_addMobjFlags:
	ldx mobjIndex
	ora mobjFlags,x
	sta mobjFlags,x
	rts

_setMobjMovecount:
	ldx mobjIndex
	sta mobjMovecount,x
	rts

_incMobjMovecount:
	ldx mobjIndex
	inc mobjMovecount,x
	rts

_setMobjStateIndex:
	ldx mobjIndex
	sta mobjStateIndex,x
	rts

_setMobjTimeout:
	ldx mobjIndex
	sta mobjTimeout,x
	rts

texFrameTexture:
!ifopt HALFRES=1
; the object sets (generators/charhalf.mjs): the transparent types draw from the textures 26.. of the wall format
!gen hrtftex
!else
	!byte 8, 11, 14, 17, 11, 22, 22, 23
	!byte 23, 23, 23, 23, 24, 21, 24, 22
	!byte 20, 23, 22, 20, 20, 20, 20, 19
	!byte 20, 19, 25
!endif

!ifopt HALFRES=1
; the width in columns of an object at the height h is h * k / 8 (rounded): k = 8 / 5 / 4 / 3 / 2 where the original's half width was h>>1 / (h + h>>2)>>2 / h>>2 / (h + h>>1)>>3 / h>>3 (its scales 2, 3, 4, 5, 8)
texFrameWidthK:
	!byte 3, 3, 5, 5, 3, 3, 3, 3
	!byte 2, 2, 2, 2, 2, 3, 2, 8
	!byte 3, 3, 3, 4, 4, 4, 5, 5
	!byte 5, 4, 8
!else
texFrameWidthScale:
	!byte 5, 5, 3, 3, 5, 5, 5, 5
	!byte 8, 8, 8, 8, 8, 5, 8, 2
	!byte 5, 5, 5, 4, 4, 4, 3, 3
	!byte 3, 4, 2
!endif

; from the bottom of the texture
texFrameStartY:
!ifopt HALFRES=1
; HALFRES: 0 = the piece is stored in the bottom half of its texture, 16 = in the top half
!gen hrtfsy
!else
	!byte 0, 0, 0, 0, 0, 8, 0, 8
	!byte 24, 24, 16, 16, 16, 0, 0, 16
	!byte 24, 0, 24, 0, 0, 8, 16, 0
	!byte 24, 16, 0
!endif

texFrameHeight:
	!byte 0, 0, 0, 0, 0, 8, 8, 8
	!byte 8, 8, 8, 8, 16, 0, 16, 4
	!byte 8, 8, 8, 8, 8, 8, 8, 16
	!byte 8, 16, 32

; the next three tables could be codified quite easily
; but it would only save a handful of bytes

texFrameSolid:
	!byte 1, 1, 1, 1, 1, 0, 0, 0
	!byte 0, 0, 0, 0, 0, 1, 0, 0
	!byte 0, 0, 0, 0, 0, 0, 0, 0
	!byte 0, 0, 0

texFrameStartX:
	!byte 0, 0, 0, 0, 0, 0, 0, 0
	!byte 0, 8, 0, 8, 0, 0, 0, 0
	!byte 0, 0, 0, 0, 0, 0, 0, 0
	!byte 0, 0, 0

; either 8 or 16
texFrameWidth:
	!byte 0, 0, 0, 0, 0, 16, 16, 16
	!byte 8, 8, 8, 8, 16, 0, 16, 16
	!byte 16, 16, 16, 16, 16, 16, 16, 16
	!byte 16, 16, 16

isPickup:
	!byte 0, 0, 0, 0, 0, 1, 1, 1
	!byte 1, 1, 1, 1, 0, 0, 0, 0
	!byte 1, 1, 1, 0, 1, 0, 0, 0
	!byte 0, 0, 0


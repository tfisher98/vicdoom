; stage 0: the smallest C=128 program the mjs tool stack can build -- BASIC stub, a message through the KERNAL, a marker byte, a key loop.
; It exists to prove the chain: asm6502.mjs -> .prg -> d64lib -> x128 autostart -> monitor reads (screen RAM + the marker).
CHROUT = $ffd2
GETIN  = $ffe4
MARK   = $1300          ; set to $a5 once the program is running, then counts keys pressed at MARK+1

* = $1c01
        !word bend      ; BASIC: next line link
        !word 10        ; line 10
        !byte $9e       ; SYS
        !byte $37,$31,$38,$31   ; "7181" = $1c0d
        !byte 0         ; end of line
bend:   !word 0         ; end of program

start:  lda #$93        ; clear screen
        jsr CHROUT
        ldy #0
msg:    lda text,y
        beq done
        jsr CHROUT
        iny
        bne msg
done:   lda #$a5
        sta MARK
        lda #0
        sta MARK+1
keys:   jsr GETIN
        beq keys
        inc MARK+1
        jmp keys

text:   !byte $56,$49,$43,$44,$4f,$4f,$4d,$20,$31,$32,$38,$20,$4d,$4a,$53,$0d,0     ; "VICDOOM 128 MJS" return

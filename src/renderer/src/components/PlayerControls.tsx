import { useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent, type WheelEvent } from 'react'
import { cutsDuration, toOut, toSrc } from '@shared/cuts'
import type { Cut } from '@shared/types'
import type { Player } from '../lib/player'
import { capturePointer } from '../lib/pointer'
import { Icon, PauseIcon, PlayIcon } from './Icon'

/** 8.34 → "00:08.3" (com décimo, pra achar o ponto certo) */
function fmtPrecise(sec: number): string {
  const d = Math.max(0, Math.round(sec * 10))
  const m = Math.floor(d / 600)
  const s = Math.floor((d % 600) / 10)
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${d % 10}`
}

function fmtShort(sec: number): string {
  const s = Math.max(0, Math.round(sec))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

const FRAME = 1 / 30

interface SeekProps {
  player: Player
  cuts: Cut[]
  /** momento do zoom no pico (s na live) */
  zoomAt?: number | null
  disabled: boolean
}

/**
 * Barra do player do preview: arrastar busca o ponto com o quadro atualizando na hora; passar o
 * mouse mostra o tempo; setas andam 1 s (Shift: 5 s) e vírgula/ponto andam um quadro.
 */
export function SeekBar({ player, cuts, zoomAt, disabled }: SeekProps) {
  const trackRef = useRef<HTMLDivElement | null>(null)
  const drag = useRef<{ wasPlaying: boolean } | null>(null)
  const [hover, setHover] = useState<number | null>(null)
  const [dragging, setDragging] = useState(false)

  const dur = Math.max(0.1, cutsDuration(cuts))
  const elapsed = cuts.length ? toOut(cuts, player.time) : 0
  const pos = Math.max(0, Math.min(1, elapsed / dur))
  const joins = cuts.slice(1).map((k) => toOut(cuts, k.s) / dur)
  const zoomMark = zoomAt != null && cuts.length ? toOut(cuts, zoomAt) / dur : null

  const ratioAt = (clientX: number): number => {
    const r = trackRef.current?.getBoundingClientRect()
    if (!r || r.width <= 0) return 0
    return Math.max(0, Math.min(1, (clientX - r.left) / r.width))
  }
  // não deixa cair exatamente no fim: o play voltaria pro começo
  const seekOut = (o: number): void => player.seek(toSrc(cuts, Math.max(0, Math.min(dur - 0.05, o))))

  const onDown = (e: RPointerEvent): void => {
    if (disabled || e.button !== 0) return
    capturePointer(e)
    drag.current = { wasPlaying: player.playing }
    if (player.playing) player.pause()
    setDragging(true)
    seekOut(ratioAt(e.clientX) * dur)
  }
  const onMove = (e: RPointerEvent): void => {
    const r = ratioAt(e.clientX)
    setHover(r)
    if (drag.current) seekOut(r * dur)
  }
  const onUp = (): void => {
    const d = drag.current
    drag.current = null
    setDragging(false)
    if (d?.wasPlaying) player.play()
  }
  const onKey = (e: KeyboardEvent): void => {
    if (disabled) return
    const step = e.shiftKey ? 5 : 1
    let to: number | null = null
    if (e.key === 'ArrowLeft') to = elapsed - step
    else if (e.key === 'ArrowRight') to = elapsed + step
    else if (e.key === ',') to = elapsed - FRAME
    else if (e.key === '.') to = elapsed + FRAME
    else if (e.key === 'Home') to = 0
    else if (e.key === 'End') to = dur
    else if (e.key === ' ' || e.key === 'k') {
      e.preventDefault()
      player.toggle()
      return
    }
    if (to === null) return
    e.preventDefault()
    if (player.playing && e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') player.pause()
    seekOut(to)
  }

  const tip = dragging ? pos : hover
  return (
    <div
      className={`pc-seek${disabled ? ' disabled' : ''}${dragging ? ' dragging' : ''}`}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label="Posição no corte"
      aria-valuemin={0}
      aria-valuemax={Math.round(dur)}
      aria-valuenow={Math.round(elapsed)}
      aria-valuetext={`${fmtPrecise(elapsed)} de ${fmtShort(dur)}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onPointerLeave={() => setHover(null)}
      onKeyDown={onKey}
    >
      <div className="pc-track" ref={trackRef}>
        <span className="pc-fill" style={{ width: `${pos * 100}%` }} />
        {hover !== null && !dragging && <span className="pc-ghost" style={{ width: `${hover * 100}%` }} />}
        {joins.map((j, i) => (
          <i key={i} className="pc-join" style={{ left: `${j * 100}%` }} />
        ))}
        {zoomMark !== null && zoomMark >= 0 && zoomMark <= 1 && (
          <i className="pc-zoom" style={{ left: `${zoomMark * 100}%` }} title="Zoom no pico" />
        )}
        <span className="pc-thumb" style={{ left: `${pos * 100}%` }} />
      </div>
      {tip !== null && !disabled && (
        <span className="pc-tip mono" style={{ left: `${tip * 100}%` }}>
          {fmtPrecise(tip * dur)}
        </span>
      )}
    </div>
  )
}

interface RowProps {
  player: Player
  cuts: Cut[]
  disabled: boolean
}

/** Tocar/pausar, voltar e avançar 5 s, um quadro pra cada lado e o tempo com décimo. */
export function TransportRow({ player, cuts, disabled }: RowProps) {
  const dur = Math.max(0.1, cutsDuration(cuts))
  const elapsed = cuts.length ? toOut(cuts, player.time) : 0
  const jump = (d: number): void => {
    if (d > -1 && d < 1 && player.playing) player.pause()
    player.seek(toSrc(cuts, Math.max(0, Math.min(dur - 0.05, elapsed + d))))
  }
  return (
    <div className="pc-row">
      <button
        className="pc-btn mono"
        disabled={disabled}
        onClick={() => jump(-5)}
        aria-label="Voltar 5 segundos"
        title="Voltar 5 s"
      >
        −5s
      </button>
      <button
        className="pc-btn mono"
        disabled={disabled}
        onClick={() => jump(-FRAME)}
        aria-label="Quadro anterior"
        title="Quadro anterior (vírgula)"
      >
        ‹
      </button>
      <button className="pc-play" disabled={disabled} onClick={player.toggle} aria-label={player.playing ? 'Pausar' : 'Tocar'}>
        {player.playing ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
      </button>
      <button
        className="pc-btn mono"
        disabled={disabled}
        onClick={() => jump(FRAME)}
        aria-label="Próximo quadro"
        title="Próximo quadro (ponto)"
      >
        ›
      </button>
      <button
        className="pc-btn mono"
        disabled={disabled}
        onClick={() => jump(5)}
        aria-label="Avançar 5 segundos"
        title="Avançar 5 s"
      >
        +5s
      </button>
      <span className="pc-time mono">
        <b>{fmtPrecise(elapsed)}</b> / {fmtShort(dur)}
      </span>
    </div>
  )
}

/** Volume do preview, em pé ao lado do vídeo: arrastar, rodinha do mouse ou setas; o ícone muta. */
export function VolumeControl({ player, height }: { player: Player; height: number }) {
  const trackRef = useRef<HTMLDivElement | null>(null)
  const dragging = useRef(false)
  const level = player.muted ? 0 : player.volume

  const valueAt = (clientY: number): number => {
    const r = trackRef.current?.getBoundingClientRect()
    if (!r || r.height <= 0) return level
    return Math.max(0, Math.min(1, 1 - (clientY - r.top) / r.height))
  }
  const onDown = (e: RPointerEvent): void => {
    if (e.button !== 0) return
    capturePointer(e)
    dragging.current = true
    player.setVolume(valueAt(e.clientY))
  }
  const onMove = (e: RPointerEvent): void => {
    if (dragging.current) player.setVolume(valueAt(e.clientY))
  }
  const onUp = (): void => {
    dragging.current = false
  }
  const onWheel = (e: WheelEvent): void => player.setVolume(level + (e.deltaY < 0 ? 0.05 : -0.05))
  const onKey = (e: KeyboardEvent): void => {
    const d = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 0.05 : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -0.05 : 0
    if (!d) return
    e.preventDefault()
    player.setVolume(level + d)
  }
  const icon = level === 0 ? 'volumeX' : level < 0.5 ? 'volumeLow' : 'volume'

  return (
    <div className="pc-vol" style={{ height }}>
      <span className="pc-vol-num mono">{Math.round(level * 100)}</span>
      <div
        className="pc-vol-slider"
        role="slider"
        tabIndex={0}
        aria-label="Volume do preview"
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(level * 100)}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onWheel={onWheel}
        onKeyDown={onKey}
      >
        <div className="pc-vol-track" ref={trackRef}>
          <span className="pc-vol-fill" style={{ height: `${level * 100}%` }} />
          <span className="pc-vol-thumb" style={{ bottom: `${level * 100}%` }} />
        </div>
      </div>
      <button
        className="pc-vol-mute"
        onClick={player.toggleMute}
        aria-label={level === 0 ? 'Ligar o som' : 'Tirar o som'}
        title={level === 0 ? 'Ligar o som' : 'Tirar o som'}
      >
        <Icon name={icon} size={18} />
      </button>
    </div>
  )
}

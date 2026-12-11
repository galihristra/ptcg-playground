import { useState, type CSSProperties } from 'react'
import type { CardInstance } from '../../lib/playtest/types'
import { imageUrl, type Card } from '../../lib/types'
import { subtitle } from './ui'
import type { OnMenu } from './useBoard'

/** The card image over a plain text face, which stays visible until the image has loaded (or if there is none). */
export function CardFace({ card }: { card: Card }) {
  const [loaded, setLoaded] = useState(false)
  const [broken, setBroken] = useState(false)
  const src = broken ? undefined : imageUrl(card, 'low')
  return (
    <span className="relative block aspect-[5/7] w-full overflow-hidden rounded-lg bg-slate-800">
      <span className="flex h-full flex-col items-center justify-center gap-1 p-1 text-center">
        <span className="text-xs font-semibold leading-tight text-slate-100">{card.name}</span>
        <span className="text-[10px] leading-tight text-slate-400">{subtitle(card)}</span>
      </span>
      {src && (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          className={`absolute inset-0 h-full w-full object-cover ${loaded ? '' : 'opacity-0'}`}
          onLoad={() => setLoaded(true)}
          onError={() => setBroken(true)}
        />
      )}
    </span>
  )
}

interface CardButtonProps {
  instance: CardInstance
  selected: boolean
  /** Size classes; the card keeps a 5:7 shape, so one dimension is enough. */
  className?: string
  style?: CSSProperties
  onSelect: (uid: string) => void
  onMenu: OnMenu
  /** Double-click: play the card. Only cards in the hand at the bottom have it. */
  onPlay?: (uid: string) => void
}

export function CardButton({ instance, selected, className = '', style, onSelect, onMenu, onPlay }: CardButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={`${instance.card.name}, ${subtitle(instance.card)}`}
      onClick={() => onSelect(instance.uid)}
      onDoubleClick={onPlay && (() => onPlay(instance.uid))}
      onContextMenu={(e) => onMenu(instance.uid, e)}
      style={style}
      className={`${className} block aspect-[5/7] shrink-0 rounded-lg ring-2 transition ${selected ? 'ring-amber-400' : 'ring-transparent hover:ring-slate-500'}`}
    >
      <CardFace card={instance.card} />
    </button>
  )
}

/** A face-down card. */
export function CardBack({ className = '', style }: { className?: string; style?: CSSProperties }) {
  return (
    <span
      aria-hidden
      style={style}
      className={`${className} block aspect-[5/7] shrink-0 rounded-lg border border-indigo-300/30 bg-[radial-gradient(circle_at_50%_45%,rgb(129_140_248/0.5),transparent_35%),linear-gradient(135deg,rgb(49_46_129),rgb(15_23_42))]`}
    />
  )
}

export function CountBadge({ count }: { count: number }) {
  return <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-red-600 px-1 text-center text-xs font-bold leading-5 text-white shadow">{count}</span>
}

export function EmptySpot({ label, style }: { label?: string; style: CSSProperties }) {
  return (
    <span style={style} className="flex aspect-[5/7] shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-700 p-1 text-center text-[11px] text-slate-500">
      {label}
    </span>
  )
}

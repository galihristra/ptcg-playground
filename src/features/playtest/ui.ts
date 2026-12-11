// Shared class names and small helpers for the playtest board.

import type { Card } from '../../lib/types'
import type { CardAction } from './cardActions'

export const btn = 'rounded-md bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-40'
export const primaryBtn = 'rounded-md bg-amber-400 px-2.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-40'
export const dangerBtn = 'rounded-md bg-red-900/70 px-2.5 py-1.5 text-xs font-medium text-red-100 hover:bg-red-800'
export const toneClass = (tone: CardAction['tone']) => (tone === 'primary' ? primaryBtn : tone === 'danger' ? dangerBtn : btn)

/** A size container: children can size themselves with cqw/cqh, so cards scale to the space they have. */
export const cq = 'min-h-0 min-w-0 [container-type:size]'
export const box = 'rounded-xl border border-slate-800 bg-slate-900/50'
/** The height of a card that has to fit `count` cards side by side in its container (5:7 cards). */
export const fitHeight = (count: number, gapPx = 6) => `min(100cqh, calc((100cqw - ${(count - 1) * gapPx}px) / ${count} * 1.4))`

export function subtitle(card: Card): string {
  if (card.category === 'Pokemon') return [card.stage, card.hp ? `${card.hp} HP` : ''].filter(Boolean).join(' · ')
  if (card.category === 'Trainer') return card.trainerType ?? 'Trainer'
  return 'Energy'
}

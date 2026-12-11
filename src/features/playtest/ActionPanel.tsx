import { findSlot, topCard, type CardLocation } from '../../lib/playtest/selectors'
import type { GameState } from '../../lib/playtest/types'
import type { CardAction } from './cardActions'
import { subtitle, toneClass } from './ui'

/** The actions for one card, as buttons. */
export function ActionButtons({ actions, onRun }: { actions: CardAction[]; onRun: (action: CardAction) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {actions.map((action) => (
        <button key={action.label} type="button" className={toneClass(action.tone)} onClick={() => onRun(action)}>
          {action.label}
        </button>
      ))}
    </div>
  )
}

/** One line about the selected card: whose it is, what it is, and its HP or evolution when in play. */
export function SelectedSummary({ game, selected }: { game: GameState; selected: CardLocation }) {
  const inPlay = findSlot(game, selected.card.uid)
  const isTop = inPlay && topCard(inPlay.slot).uid === selected.card.uid
  const hp = selected.card.card.hp
  const extra: string[] = []
  if (isTop && hp) extra.push(`${Math.max(0, hp - inPlay.slot.damage)} / ${hp} HP left`)
  if (isTop && inPlay.slot.stack.length > 1) extra.push(`on ${inPlay.slot.stack[inPlay.slot.stack.length - 2].card.name}`)
  if (inPlay && !isTop) extra.push(`attached to ${topCard(inPlay.slot).card.name}`)
  return (
    <p className="text-sm">
      {game.mode === 'versus' && <span className="text-slate-400">{game.players[selected.owner]?.name ?? ''} · </span>}
      <span className="font-semibold">{selected.card.card.name}</span>
      <span className="text-slate-400"> · {[subtitle(selected.card.card), ...extra].join(' · ')}</span>
    </p>
  )
}

import type { CardLocation } from '../../lib/playtest/selectors'
import type { CardInstance } from '../../lib/playtest/types'
import { ActionButtons, SelectedSummary } from './ActionPanel'
import { CardButton } from './CardFace'
import type { CardAction } from './cardActions'
import { btn } from './ui'
import type { Board, OpenPile, Pile } from './useBoard'

const PILE_TITLE: Record<Pile, string> = { deck: 'Deck (top card first)', discard: 'Discard pile', lostZone: 'Lost Zone' }

interface PilePopupProps {
  b: Board
  pile: OpenPile
  cards: CardInstance[]
  /** The selected card, when it is in this pile. Its actions show under the cards. */
  selected: CardLocation | null
  actions: CardAction[]
}

/** A dialog listing a deck, discard pile or Lost Zone, where any card can be picked and moved. */
export function PilePopup({ b, pile, cards, selected, actions }: PilePopupProps) {
  const versus = b.game.mode === 'versus'
  const owner = b.game.players[pile.player]?.name ?? ''
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={`${versus ? `${owner} · ` : ''}${PILE_TITLE[pile.pile]}`}>
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/60" onClick={b.closePile} />
      <div className="relative flex max-h-[85dvh] w-full max-w-4xl flex-col gap-2 rounded-xl border border-slate-800 bg-slate-950 p-3 shadow-2xl">
        <div className="flex items-center gap-2">
          <h2 className="mr-auto text-sm font-semibold">
            {versus && <span className="text-slate-400">{owner} · </span>}
            {PILE_TITLE[pile.pile]} · {cards.length}
          </h2>
          {pile.pile === 'deck' && (
            <button type="button" className={btn} onClick={() => b.dispatch({ type: 'SHUFFLE_DECK', player: pile.player })}>
              Shuffle
            </button>
          )}
          <button type="button" className={btn} onClick={b.closePile}>
            Close
          </button>
        </div>
        {pile.pile === 'deck' && <p className="text-xs text-slate-400">Pick a card to move it. Shuffle the deck when you are done searching.</p>}
        {cards.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">Empty.</p>
        ) : (
          <div className="flex min-h-0 flex-wrap gap-2 overflow-y-auto p-0.5">
            {cards.map((c) => (
              <CardButton key={c.uid} instance={c} className="w-16 sm:w-20" selected={b.selectedUid === c.uid} onSelect={b.select} onMenu={b.openMenu} />
            ))}
          </div>
        )}
        {selected && (
          <div className="space-y-2 border-t border-slate-800 pt-2">
            <SelectedSummary game={b.game} selected={selected} />
            <ActionButtons actions={actions} onRun={(a) => b.perform(a, selected.card.uid)} />
          </div>
        )}
      </div>
    </div>
  )
}

import { currentPlayer } from '../../lib/playtest/selectors'
import { CardBack, CardFace, CountBadge, EmptySpot } from './CardFace'
import { PokemonView } from './PokemonView'
import { box, cq, fitHeight } from './ui'
import { pokemonProps, type Board } from './useBoard'

/** One player's row: Prize cards, Bench, then Deck and Discard. */
export function PlayerRow({ b, player }: { b: Board; player: number }) {
  const p = b.game.players[player]
  const versus = b.game.mode === 'versus'
  const who = versus ? `${p.name} · ` : ''
  const isTurn = versus && b.game.phase === 'playing' && currentPlayer(b.game) === player
  const benchSlots = Math.max(5, p.bench.length)
  const benchHeight = { height: fitHeight(benchSlots) }
  const piles = p.lostZone.length > 0 ? 3 : 2
  const pileHeight = { height: fitHeight(piles, 8) }
  const lastDiscard = p.discard[p.discard.length - 1]
  const pileLabel = 'pointer-events-none absolute inset-x-0 bottom-0 rounded-b-lg bg-slate-950/75 py-0.5 text-center text-[10px] font-medium text-slate-100'

  return (
    <div className={cq}>
      <div className="grid h-full grid-cols-[minmax(0,1fr)_minmax(0,4.5fr)_minmax(0,1.7fr)] gap-2">
        <section aria-label={`${who}Prize cards`} className={`${box} flex min-h-0 flex-col p-1.5 ${isTurn ? 'border-amber-400/50' : ''}`}>
          <p className="truncate text-[11px] font-semibold">
            {versus && <span className={isTurn ? 'text-amber-300' : 'text-slate-200'}>{p.name} </span>}
            <span className="font-normal text-slate-400">Prizes</span>
          </p>
          <div className={`${cq} flex flex-1 items-center justify-center`}>
            <button
              type="button"
              disabled={p.prizes.length === 0}
              title="Take a Prize card"
              aria-label={`Take a Prize card, ${p.prizes.length} left`}
              onClick={() => b.dispatch({ type: 'TAKE_PRIZE', uid: p.prizes[0].uid })}
              className="relative aspect-[5/7] rounded-lg ring-2 ring-transparent hover:ring-slate-500 disabled:opacity-40 disabled:hover:ring-transparent"
              style={{ height: 'min(calc(100cqh - 4px), calc(100cqw * 1.4 - 4px))' }}
            >
              {p.prizes.length > 0 ? <CardBack className="h-full" /> : <EmptySpot style={{ height: '100%' }} />}
              <CountBadge count={p.prizes.length} />
            </button>
          </div>
        </section>

        <section aria-label={`${who}Bench`} className={`${box} ${cq} flex items-center justify-center gap-1.5 p-1.5`}>
          {p.bench.map((slot) => (
            <PokemonView key={slot.id} style={benchHeight} {...pokemonProps(b, player, slot)} />
          ))}
          {Array.from({ length: Math.max(0, 5 - p.bench.length) }, (_, i) => (
            <EmptySpot key={i} style={benchHeight} label={i === 0 && p.bench.length === 0 ? 'Bench' : undefined} />
          ))}
        </section>

        <section aria-label={`${who}Deck and discard`} className={`${box} ${cq} flex items-center justify-center gap-2 p-1.5`}>
          <button type="button" title="Search the deck" aria-label={`Deck, ${p.deck.length} cards. Search`} onClick={() => b.showPile(player, 'deck')} className="relative rounded-lg ring-2 ring-transparent hover:ring-slate-500" style={pileHeight}>
            {p.deck.length > 0 ? <CardBack className="h-full" /> : <EmptySpot style={{ height: '100%' }} />}
            <span className={pileLabel}>Deck</span>
            <CountBadge count={p.deck.length} />
          </button>
          <button
            type="button"
            title="View the discard pile"
            aria-label={`Discard pile, ${p.discard.length} cards. View`}
            onClick={() => b.showPile(player, 'discard')}
            className="relative aspect-[5/7] rounded-lg ring-2 ring-transparent hover:ring-slate-500"
            style={pileHeight}
          >
            {lastDiscard ? <CardFace card={lastDiscard.card} /> : <EmptySpot style={{ height: '100%' }} />}
            <span className={pileLabel}>Discard</span>
            <CountBadge count={p.discard.length} />
          </button>
          {p.lostZone.length > 0 && (
            <button type="button" title="View the Lost Zone" onClick={() => b.showPile(player, 'lostZone')} className="relative aspect-[5/7] rounded-lg ring-2 ring-transparent hover:ring-slate-500" style={pileHeight}>
              <CardFace card={p.lostZone[p.lostZone.length - 1].card} />
              <span className={pileLabel}>Lost Zone</span>
              <CountBadge count={p.lostZone.length} />
            </button>
          )}
        </section>
      </div>
    </div>
  )
}

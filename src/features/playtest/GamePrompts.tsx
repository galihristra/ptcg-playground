import { needsPromotion } from '../../lib/playtest/selectors'
import { btn, primaryBtn } from './ui'
import type { Board } from './useBoard'

const cards = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** The draw counts offered for the mulligan bonus: each count up to 3, otherwise 1 and all of them. */
const bonusCounts = (bonus: number) => (bonus <= 3 ? Array.from({ length: bonus }, (_, i) => i + 1) : [1, bonus])

/** What the game is waiting for: extra cards from mulligans, Prize cards after a Knock Out, and a new Active Pokémon. */
export function GamePrompts({ b }: { b: Board }) {
  const { game, dispatch } = b
  if (game.phase !== 'playing') return null
  const versus = game.mode === 'versus'
  const who = (player: number) => (versus ? <span className="font-semibold">{game.players[player].name}: </span> : null)

  const prompts = game.players.flatMap((p, player) => {
    const out = []
    if (p.mulliganBonus > 0 && p.deck.length > 0) {
      out.push(
        <li key={`bonus-${player}`} className="space-y-1.5">
          <p className="text-sm">
            {who(player)}Draw extra cards for the opponent’s mulligans (up to {p.mulliganBonus}).
          </p>
          <div className="flex flex-wrap gap-1.5">
            {bonusCounts(p.mulliganBonus).map((count) => (
              <button key={count} type="button" className={primaryBtn} onClick={() => dispatch({ type: 'DRAW_MULLIGAN_BONUS', player, count })}>
                Draw {count}
              </button>
            ))}
            <button type="button" className={btn} onClick={() => dispatch({ type: 'DRAW_MULLIGAN_BONUS', player, count: 0 })}>
              Skip
            </button>
          </div>
        </li>,
      )
    }
    if (p.pendingPrizes > 0 && p.prizes.length > 0) {
      const count = Math.min(p.pendingPrizes, p.prizes.length)
      out.push(
        <li key={`prizes-${player}`} className="space-y-1.5">
          <p className="text-sm">
            {who(player)}Take {cards(count, 'Prize card')} for the Knock Out.
          </p>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={primaryBtn} onClick={() => dispatch({ type: 'TAKE_PENDING_PRIZES', player })}>
              Take {cards(count, 'Prize card')}
            </button>
            <button type="button" className={btn} onClick={() => dispatch({ type: 'SKIP_PENDING_PRIZES', player })}>
              Skip
            </button>
          </div>
        </li>,
      )
    }
    if (needsPromotion(game, player)) {
      out.push(
        <li key={`promote-${player}`}>
          <p className="text-sm text-emerald-300">
            {who(player)}Choose a new Active Pokémon: click a highlighted Benched Pokémon.
          </p>
        </li>,
      )
    }
    return out
  })

  if (prompts.length === 0) return null
  return (
    <ul aria-label="Waiting for" className="space-y-3">
      {prompts}
    </ul>
  )
}

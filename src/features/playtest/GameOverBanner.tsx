import type { GameResult, WinReason } from '../../lib/playtest/selectors'
import type { GameState } from '../../lib/playtest/types'
import { btn, primaryBtn } from './ui'

function describe(game: GameState, result: GameResult): { title: string; detail: string } {
  if (game.mode === 'solo') {
    return result.winner === 0
      ? { title: 'You win!', detail: 'You took all your Prize cards.' }
      : { title: 'Out of cards', detail: 'The deck was empty at the start of the turn, so the game is lost.' }
  }
  if (result.winner === null) return { title: 'It’s a draw', detail: 'Both players won at the same time.' }
  const winner = game.players[result.winner].name
  const loser = game.players[result.winner === 0 ? 1 : 0].name
  const why: Record<WinReason, string> = {
    prizes: `${winner} took all their Prize cards`,
    'no-pokemon': `${loser} has no Pokémon in play`,
    'deck-out': `${loser} had no cards to draw at the start of their turn`,
  }
  return { title: `${winner} wins!`, detail: `${result.reasons.map((r) => why[r]).join(', and ')}.` }
}

/** Covers the board when the game is over. Derived from the state, so moving cards back removes it. */
export function GameOverBanner({ game, result, onKeepPlaying, onRestart }: { game: GameState; result: GameResult; onKeepPlaying: () => void; onRestart: () => void }) {
  const { title, detail } = describe(game, result)
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/70 p-4">
      <div role="alertdialog" aria-labelledby="game-over-title" aria-describedby="game-over-detail" className="w-full max-w-sm space-y-3 rounded-xl border border-amber-400/40 bg-slate-900 p-5 text-center shadow-2xl">
        <h2 id="game-over-title" className="text-xl font-bold text-amber-300">
          {title}
        </h2>
        <p id="game-over-detail" className="text-sm text-slate-300">
          {detail}
        </p>
        <div className="flex justify-center gap-2">
          <button type="button" className={btn} onClick={onKeepPlaying}>
            Keep playing
          </button>
          <button type="button" className={primaryBtn} onClick={onRestart}>
            Restart
          </button>
        </div>
      </div>
    </div>
  )
}

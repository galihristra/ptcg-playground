import { currentPlayer, ownTurn } from '../../lib/playtest/selectors'
import { useHistoryAvailability } from '../../store/playtestStore'
import { AutoplayMenu } from './AutoplayMenu'
import { btn, primaryBtn } from './ui'
import type { Board } from './useBoard'

interface PlaytestHeaderProps {
  b: Board
  /** The side at the bottom of the board (always 0 in solo). */
  me: number
  them: number
  /** A deck's card count and legality, shown as the title's tooltip. */
  deckStatus: (player: number) => string
  warningCount: number
  showOpponentHand: boolean
  onShowOpponentHand: (show: boolean) => void
  logOpen: boolean
  onToggleLog: () => void
  onExit: () => void
  onRestart: () => void
}

/** The bar over the board: the game title, whose turn it is, and the turn and setup controls. */
export function PlaytestHeader({ b, me, them, deckStatus, warningCount, showOpponentHand, onShowOpponentHand, logOpen, onToggleLog, onExit, onRestart }: PlaytestHeaderProps) {
  const { game, dispatch } = b
  const versus = game.mode === 'versus'
  const nameOf = (player: number) => game.players[player]?.name ?? ''
  const turnOwner = currentPlayer(game)
  const meP = game.players[me]
  const turnP = game.players[turnOwner]
  const { canUndo, canRedo } = useHistoryAvailability()
  const mod = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+'

  return (
    <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-slate-800 bg-slate-950 px-3 py-1.5">
      <button type="button" className={btn} onClick={onExit}>
        Back to deck
      </button>
      <h1 className="min-w-0 truncate text-sm font-semibold" title={versus ? `${nameOf(0)}: ${deckStatus(0)}\n${nameOf(1)}: ${deckStatus(1)}` : deckStatus(0)}>
        {versus ? `${nameOf(0)} vs ${nameOf(1)}` : nameOf(0)}
      </h1>
      <p className="text-xs text-slate-400" aria-live="polite">
        {game.phase === 'setup' ? (
          <span className="font-semibold text-slate-200">Setup{meP.mulligans > 0 ? ` · ${versus ? `${nameOf(me)} ` : ''}mulligans: ${meP.mulligans}` : ''}</span>
        ) : versus ? (
          <>
            <span className="font-semibold text-slate-200">Turn {game.turn}</span> · <span className="text-amber-300">{turnP.name}</span>’s turn ({ownTurn(game, turnOwner) === 1 ? 'their first' : `their turn ${ownTurn(game, turnOwner)}`})
          </>
        ) : (
          <>
            <span className="font-semibold text-slate-200">Turn {game.turn}</span> · going {meP.goingFirst ? 'first' : 'second'}
          </>
        )}
      </p>

      <div className="ml-auto flex flex-wrap items-center gap-1.5">
        <div role="group" aria-label="History" className="flex gap-1">
          <button type="button" className={btn} disabled={!canUndo} onClick={b.undo} title={`Undo the last action (${mod}Z)`}>
            Undo
          </button>
          <button type="button" className={btn} disabled={!canRedo} onClick={b.redo} title={`Redo (${mod}Shift+Z)`}>
            Redo
          </button>
        </div>
        <span className="mx-1 h-5 w-px bg-slate-800" aria-hidden />
        {game.phase === 'setup' ? (
          <>
            <button type="button" className={btn} onClick={() => dispatch({ type: 'MULLIGAN', player: me })}>
              {versus ? `Mulligan ${nameOf(me)}` : 'Mulligan'}
            </button>
            <button type="button" className={btn} onClick={() => dispatch({ type: 'FLIP_COIN' })}>
              Flip coin
            </button>
            <button type="button" className={primaryBtn} onClick={() => dispatch({ type: 'START_GAME', goingFirst: true })}>
              {versus ? `${nameOf(0)} goes first` : 'Start, going first'}
            </button>
            <button type="button" className={primaryBtn} onClick={() => dispatch({ type: 'START_GAME', goingFirst: false })}>
              {versus ? `${nameOf(1)} goes first` : 'Start, going second'}
            </button>
          </>
        ) : (
          <>
            <button type="button" className={game.automation.turnDraw ? btn : primaryBtn} disabled={turnP.deck.length === 0} onClick={() => dispatch({ type: 'DRAW', count: 1, player: turnOwner })}>
              {versus ? `Draw for ${turnP.name}` : 'Draw'}
            </button>
            <button type="button" className={btn} onClick={() => dispatch({ type: 'FLIP_COIN' })}>
              Flip coin
            </button>
            {!game.automation.checkup && (
              <button type="button" className={btn} onClick={() => dispatch({ type: 'POKEMON_CHECKUP' })} title="Apply Poison, Burn, Asleep and Paralysis now">
                Checkup
              </button>
            )}
            <button type="button" className={btn} onClick={() => dispatch({ type: 'END_TURN' })}>
              End turn
            </button>
          </>
        )}
        {versus && (
          <>
            <span className="mx-1 h-5 w-px bg-slate-800" aria-hidden />
            <div role="group" aria-label="Side at the bottom" className="flex rounded-md bg-slate-800 p-0.5">
              {[0, 1].map((i) => (
                <button
                  key={i}
                  type="button"
                  aria-pressed={me === i}
                  onClick={() => b.setViewer(i)}
                  className={`max-w-32 truncate rounded px-2 py-1 text-xs font-medium ${me === i ? 'bg-slate-600 text-white' : 'text-slate-300 hover:text-white'}`}
                >
                  {nameOf(i)}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-1.5 text-xs text-slate-300">
              <input type="checkbox" className="accent-amber-400" checked={showOpponentHand} onChange={(e) => onShowOpponentHand(e.target.checked)} />
              Show {nameOf(them)}’s hand
            </label>
          </>
        )}
        <button type="button" className={`${btn} relative xl:hidden`} aria-expanded={logOpen} onClick={onToggleLog}>
          Log
          {warningCount > 0 && <span className="ml-1.5 rounded-full bg-amber-400 px-1.5 text-[10px] font-bold text-slate-950">{warningCount}</span>}
        </button>
        <AutoplayMenu b={b} />
        <button type="button" className={btn} onClick={onRestart}>
          Restart
        </button>
      </div>
    </header>
  )
}

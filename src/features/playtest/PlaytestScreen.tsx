import { useEffect, useMemo, useState } from 'react'
import { gameResult, locate, opponentOf, stadiumInPlay } from '../../lib/playtest/selectors'
import { computeWarnings } from '../../lib/playtest/warnings'
import { validateDeck } from '../../lib/validation'
import { usePlaytestGame, usePlaytestStore } from '../../store/playtestStore'
import { useUiStore } from '../../store/uiStore'
import { useValidationContext } from '../useStandardData'
import { ActionButtons, SelectedSummary } from './ActionPanel'
import { ActiveSpot } from './ActiveSpot'
import { AttackDialog } from './AttackDialog'
import { EffectDialog } from './EffectDialog'
import { CardButton, EmptySpot } from './CardFace'
import { CardMenu } from './CardMenu'
import { actionsFor } from './cardActions'
import { GameOverBanner } from './GameOverBanner'
import { GamePrompts } from './GamePrompts'
import { HandStrip } from './HandStrip'
import { PilePopup } from './PilePopup'
import { PlayerRow } from './PlayerRow'
import { PlaytestHeader } from './PlaytestHeader'
import { Sidebar } from './Sidebar'
import { box, btn, cq } from './ui'
import { useBoard, type Board } from './useBoard'

export default function PlaytestScreen() {
  const game = usePlaytestGame()
  const ctx = useValidationContext()
  const board = useBoard(game)
  const [showOpponentHand, setShowOpponentHand] = useState(false)
  /** Below the xl breakpoint the log and warnings open in a drawer instead of a side column. */
  const [logOpen, setLogOpen] = useState(false)
  /** The game result the player chose to play on from, so the banner stays away until the result changes. */
  const [dismissedResult, setDismissedResult] = useState<string | null>(null)

  const { menu, pending, openPile, attackOpen, effect, closeMenu, cancelPending, closePile, closeAttack, cancelEffect, clearSelection, undo, redo } = board
  // Ctrl+Z / ⌘Z undoes, Ctrl+Shift+Z / ⌘Shift+Z / Ctrl+Y redoes. Left to the browser while typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      const el = e.target as HTMLElement | null
      if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return
      const key = e.key.toLowerCase()
      if (key === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      } else if (key === 'y' && !e.shiftKey) {
        e.preventDefault()
        redo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, redo])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (menu) closeMenu()
      else if (effect) cancelEffect()
      else if (attackOpen) closeAttack()
      else if (pending) cancelPending()
      else if (openPile) closePile()
      else if (logOpen) setLogOpen(false)
      else clearSelection()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menu, pending, openPile, attackOpen, effect, logOpen, closeMenu, cancelPending, closePile, closeAttack, cancelEffect, clearSelection])

  // Derived with useMemo, not inside a store selector: a selector returning a new array re-renders forever.
  const warnings = useMemo(() => (game ? computeWarnings(game) : []), [game])
  const validations = useMemo(() => (game ? game.players.map((p) => validateDeck(p.deckEntries, ctx)) : []), [game, ctx])

  const exit = () => {
    usePlaytestStore.getState().exit()
    useUiStore.getState().setView('builder')
  }

  if (!game || validations.length === 0) {
    return (
      <div className="p-6 text-sm text-slate-300">
        <p>No playtest in progress.</p>
        <button type="button" className={`${btn} mt-3`} onClick={exit}>
          Back to deck
        </button>
      </div>
    )
  }

  const b: Board = { ...board, game }
  const versus = game.mode === 'versus'
  const me = versus ? b.viewer : 0
  const them = opponentOf(me)
  const nameOf = (player: number) => game.players[player]?.name ?? ''

  const result = gameResult(game)
  const resultKey = result && `${result.winner}:${result.reasons.join()}:${game.turn}`

  const restart = (ask = true) => {
    if (!ask || game.phase === 'setup' || window.confirm(versus ? 'Start over with both decks freshly shuffled?' : 'Start over with a freshly shuffled deck?')) {
      b.closePile()
      b.setViewer(0)
      b.dispatch({ type: 'RESET' })
    }
  }

  const selected = b.selectedUid ? locate(game, b.selectedUid) : null
  const actions = selected ? actionsFor(game, selected.card.uid, me) : []
  const menuActions = menu ? actionsFor(game, menu.uid, me) : []
  const menuCard = menu ? locate(game, menu.uid) : null
  const stadium = stadiumInPlay(game)
  const pileCards = openPile ? game.players[openPile.player][openPile.pile] : []
  const selectedInPile = selected !== null && pileCards.some((c) => c.uid === selected.card.uid)

  const deckStatus = (i: number) => {
    const v = validations[i]
    return `${v.total} cards · ${v.valid ? 'Standard legal' : `${v.errors.length} deck issue${v.errors.length === 1 ? '' : 's'}`}`
  }

  const hint =
    game.phase === 'setup'
      ? versus
        ? `Set up ${nameOf(me)}: double-click a Basic Pokémon to put it in the Active Spot, then bench any others. Switch sides at the top to set up ${nameOf(them)}, then choose who goes first.`
        : 'Double-click a Basic Pokémon to put it in the Active Spot, bench any others, then start.'
      : 'Click a card to see what you can do with it. Click your Active Pokémon to attack. Double-click a card in your hand to play it, or right-click any card for its menu.'

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <PlaytestHeader
        b={b}
        me={me}
        them={them}
        deckStatus={deckStatus}
        warningCount={warnings.length}
        showOpponentHand={showOpponentHand}
        onShowOpponentHand={setShowOpponentHand}
        logOpen={logOpen}
        onToggleLog={() => setLogOpen((v) => !v)}
        onExit={exit}
        onRestart={() => restart()}
      />

      <div className="flex min-h-0 flex-1">
        <main className="relative min-h-0 min-w-0 flex-1 p-2">
          {result && resultKey !== dismissedResult && <GameOverBanner game={game} result={result} onKeepPlaying={() => setDismissedResult(resultKey)} onRestart={() => restart(false)} />}
          <div
            className={`grid h-full gap-2 ${versus ? 'grid-rows-[minmax(0,6fr)_minmax(0,17fr)_minmax(0,36fr)_minmax(0,17fr)_minmax(0,20fr)]' : 'grid-rows-[minmax(0,42fr)_minmax(0,25fr)_minmax(0,27fr)]'}`}
          >
            {versus && <HandStrip b={b} player={them} faceUp={showOpponentHand} playable={false} />}
            {versus && <PlayerRow b={b} player={them} />}

            <div className={cq}>
              <div className="grid h-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-3">
                <section aria-label="Stadium" className={`${cq} flex flex-col items-center justify-center gap-1`}>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Stadium{stadium && versus ? <span className="normal-case tracking-normal"> · {nameOf(stadium.owner)}</span> : null}
                  </p>
                  {stadium ? (
                    <CardButton
                      instance={stadium.card}
                      style={{ height: 'min(calc(100cqh - 1.5rem), 60cqh, calc(100cqw * 1.4))' }}
                      selected={b.selectedUid === stadium.card.uid}
                      onSelect={b.select}
                      onMenu={b.openMenu}
                    />
                  ) : (
                    <EmptySpot style={{ height: 'min(calc(100cqh - 1.5rem), 45cqh, calc(100cqw * 1.4))' }} label="None" />
                  )}
                </section>

                <div className="flex h-full flex-col items-center justify-center gap-2">
                  {versus ? (
                    <>
                      <ActiveSpot b={b} player={them} height="calc(50cqh - 4px)" />
                      <ActiveSpot b={b} player={me} height="calc(50cqh - 4px)" />
                    </>
                  ) : (
                    <ActiveSpot b={b} player={0} height="100cqh" />
                  )}
                </div>

                <section aria-label="Card actions" className="flex min-h-0 flex-col justify-center">
                  <div className={`${box} max-h-full space-y-2 overflow-y-auto p-2.5`}>
                    {pending ? (
                      <>
                        {selected && <SelectedSummary game={game} selected={selected} />}
                        <p className="text-sm text-emerald-300">{pending.kind === 'EVOLVE' ? 'Choose the Pokémon to evolve.' : 'Choose the Pokémon to attach it to.'}</p>
                        <button type="button" className={btn} onClick={b.cancelPending}>
                          Cancel
                        </button>
                      </>
                    ) : selected && !selectedInPile ? (
                      <>
                        <SelectedSummary game={game} selected={selected} />
                        <ActionButtons actions={actions} onRun={(a) => b.perform(a, selected.card.uid)} />
                        <button type="button" className={`${btn} text-slate-400`} onClick={b.clearSelection}>
                          Close
                        </button>
                      </>
                    ) : (
                      <>
                        <GamePrompts b={b} />
                        <p className="text-xs leading-relaxed text-slate-400">{hint}</p>
                      </>
                    )}
                  </div>
                </section>
              </div>
            </div>

            <PlayerRow b={b} player={me} />
            <HandStrip b={b} player={me} faceUp playable />
          </div>
        </main>

        <aside className="hidden w-72 shrink-0 flex-col gap-2 border-l border-slate-800 p-2 xl:flex">
          <Sidebar game={game} warnings={warnings} />
        </aside>
      </div>

      {logOpen && (
        <div className="fixed inset-0 z-40 xl:hidden">
          <button type="button" aria-label="Close log" className="absolute inset-0 bg-black/50" onClick={() => setLogOpen(false)} />
          <aside aria-label="Log and warnings" className="absolute inset-y-0 right-0 flex w-80 max-w-[90vw] flex-col gap-2 border-l border-slate-800 bg-slate-950 p-2 shadow-2xl">
            <button type="button" className={`${btn} self-end`} onClick={() => setLogOpen(false)}>
              Close
            </button>
            <Sidebar game={game} warnings={warnings} />
          </aside>
        </div>
      )}

      {attackOpen && <AttackDialog b={b} />}

      {effect && <EffectDialog b={b} />}

      {openPile && <PilePopup b={b} pile={openPile} cards={pileCards} selected={selectedInPile ? selected : null} actions={actions} />}

      {menu && menuCard && menuActions.length > 0 && <CardMenu menu={menu} card={menuCard} actions={menuActions} onRun={(a) => b.perform(a, menu.uid)} onClose={b.closeMenu} />}
    </div>
  )
}

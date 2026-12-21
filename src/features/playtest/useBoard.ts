// The board's interaction state: which card is selected, what is waiting for a target, which pile or
// menu is open, and whose side is at the bottom. All game changes go through `dispatch` here.

import { useCallback, useState, type MouseEvent } from 'react'
import { choose, isDone, startEffect, toAction, type EffectRun } from '../../lib/playtest/effects/run'
import { currentPlayer, findSlot, locate, needsPromotion } from '../../lib/playtest/selectors'
import type { Action, GameState, PokemonInPlay } from '../../lib/playtest/types'
import { usePlaytestStore } from '../../store/playtestStore'
import { canOpenAttacks, defaultAction, type CardAction } from './cardActions'

export type Pile = 'deck' | 'discard' | 'lostZone'
export type Pending = { kind: 'EVOLVE' | 'ATTACH'; uid: string }
export type OpenPile = { player: number; pile: Pile }
/** The right-click menu: which card it is for and where the pointer was. */
export type Menu = { uid: string; x: number; y: number }
export type OnMenu = (uid: string, event: MouseEvent) => void

/** Marker actions keep the Pokémon selected so damage can be added several times in a row. */
const KEEPS_SELECTION: Action['type'][] = ['ADD_DAMAGE', 'SET_CONDITION', 'TOGGLE_POISON', 'TOGGLE_BURN']

export function useBoard(game: GameState | null) {
  const [selectedUid, setSelectedUid] = useState<string | null>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  const [openPile, setOpenPile] = useState<OpenPile | null>(null)
  const [menu, setMenu] = useState<Menu | null>(null)
  /** The attack dialog for the Active Pokémon of the player whose turn it is. */
  const [attackOpen, setAttackOpen] = useState(false)
  /** A card effect waiting for a choice in the effect dialog. The game changes once the last choice is made. */
  const [effect, setEffect] = useState<EffectRun | null>(null)
  /** Versus: whose side is at the bottom. It follows the turn when a turn ends. */
  const [viewer, setViewer] = useState(0)

  // Stable, so the Escape key handler can depend on them.
  const clearSelection = useCallback(() => setSelectedUid(null), [])
  const cancelPending = useCallback(() => setPending(null), [])
  const closeMenu = useCallback(() => setMenu(null), [])
  const closePile = useCallback(() => setOpenPile(null), [])
  const closeAttack = useCallback(() => setAttackOpen(false), [])
  const cancelEffect = useCallback(() => setEffect(null), [])

  const dispatch = (action: Action) => {
    usePlaytestStore.getState().dispatch(action)
    setPending(null)
    setMenu(null)
    setAttackOpen(false)
    if (!KEEPS_SELECTION.includes(action.type)) setSelectedUid(null)
    if (action.type === 'END_TURN' || action.type === 'ATTACK' || action.type === 'START_GAME') {
      const next = usePlaytestStore.getState().game
      if (next?.mode === 'versus') setViewer(currentPlayer(next))
    }
  }
  /**
   * Undo or redo one action. The selection and any half-done pick are dropped, since the card may have
   * moved. In versus the view follows the turn when undo or redo crosses an End turn.
   */
  const travel = useCallback((direction: 'undo' | 'redo') => {
    const store = usePlaytestStore.getState()
    const before = store.game
    store[direction]()
    const after = usePlaytestStore.getState().game
    if (after === before) return
    setPending(null)
    setMenu(null)
    setAttackOpen(false)
    setEffect(null)
    setSelectedUid(null)
    if (after?.mode === 'versus' && before && after.turn !== before.turn) setViewer(currentPlayer(after))
  }, [])
  const undo = useCallback(() => travel('undo'), [travel])
  const redo = useCallback(() => travel('redo'), [travel])
  /** Applies an effect as one undoable step as soon as it needs no more choices; otherwise shows its next question. */
  const resolveEffect = (run: EffectRun | null) => {
    if (run && isDone(run)) {
      setEffect(null)
      dispatch(toAction(run))
    } else setEffect(run)
  }
  /** Selecting the Active Pokémon of the player whose turn it is also opens its attacks. */
  const select = (uid: string) => {
    setPending(null)
    const attacks = game !== null && canOpenAttacks(game, uid)
    // Clicking it again after closing the dialog opens the dialog again rather than deselecting.
    if (attacks && selectedUid === uid && !attackOpen) return setAttackOpen(true)
    const selecting = selectedUid !== uid
    setSelectedUid(selecting ? uid : null)
    setAttackOpen(selecting && attacks)
  }
  /** Runs an action from the action panel, the right-click menu or a double-click. */
  const perform = (action: CardAction, uid: string) => {
    if ('run' in action) return dispatch(action.run)
    setMenu(null)
    setSelectedUid(uid)
    if ('open' in action && action.open === 'EFFECT') {
      setSelectedUid(null)
      return resolveEffect(game ? startEffect(game, uid) : null)
    }
    if ('open' in action) return setAttackOpen(true)
    // Picking a target happens on the board, so a pile that covers it closes.
    setOpenPile(null)
    setPending({ kind: action.pick, uid })
  }
  const play = (uid: string) => {
    const action = game && defaultAction(game, uid)
    if (action) perform(action, uid)
  }
  const openMenu: OnMenu = (uid, event) => {
    event.preventDefault()
    setPending(null)
    setSelectedUid(uid)
    setMenu({ uid, x: event.clientX, y: event.clientY })
  }
  /** Clicking a highlighted Pokémon: the target of Evolve or Attach, or else the new Active Pokémon after a Knock Out. */
  const target = (slotId: string) => {
    if (pending) dispatch({ type: pending.kind, uid: pending.uid, target: slotId })
    else dispatch({ type: 'PROMOTE', benchTarget: slotId })
  }

  return {
    selectedUid,
    pending,
    openPile,
    menu,
    attackOpen,
    effect,
    /** Answers the effect's current question; the last answer applies the effect. */
    chooseEffect: (picks: string[]) => resolveEffect(effect ? choose(effect, picks) : null),
    cancelEffect,
    viewer,
    setViewer,
    dispatch,
    undo,
    redo,
    select,
    perform,
    play,
    openMenu,
    target,
    clearSelection,
    cancelPending,
    closeMenu,
    closeAttack,
    showPile: (player: number, pile: Pile) => setOpenPile({ player, pile }),
    closePile,
  }
}

/** What every part of the board needs to show cards and act on them. */
export type Board = ReturnType<typeof useBoard> & { game: GameState }

/**
 * While picking a target, every Pokémon on the card's own side is a target, except the one the card
 * is part of. Otherwise, when a player's Active Spot is empty after a Knock Out, their Bench is.
 */
export function isTargetable(b: Board, player: number, slot: PokemonInPlay): boolean {
  if (!b.pending) return needsPromotion(b.game, player) && b.game.players[player].bench.some((s) => s.id === slot.id)
  if (locate(b.game, b.pending.uid)?.owner !== player) return false
  return findSlot(b.game, b.pending.uid)?.slot.id !== slot.id
}

export function pokemonProps(b: Board, player: number, slot: PokemonInPlay) {
  return { slot, selectedUid: b.selectedUid, targetable: isTargetable(b, player, slot), onSelect: b.select, onTarget: b.target, onMenu: b.openMenu }
}

import { create } from 'zustand'
import { assertConservation } from '../lib/playtest/invariants'
import { reduce } from '../lib/playtest/reducer'
import { randomSeed } from '../lib/playtest/rng'
import { createGame, createVersusGame, defaultAutomation, type PlayerDeck } from '../lib/playtest/setup'
import type { Action, GameState } from '../lib/playtest/types'
import type { DeckEntry } from '../lib/validation'

/** How many earlier states undo keeps. A state is plain data shared structurally, so this stays small in memory. */
export const HISTORY_LIMIT = 200

interface PlaytestState {
  /** The game in progress, or null when no playtest is open. Not persisted: decks persist, games don't. */
  game: GameState | null
  /** Earlier states, oldest first. The last one is what undo goes back to. */
  past: GameState[]
  /** States that were undone, nearest first. Any new action clears them. */
  future: GameState[]
  /** Starts a fresh solo game from a deck, with the app's default automation. The seed is only passed by tests. */
  start: (entries: DeckEntry[], seed?: number, name?: string) => void
  /** Starts a fresh hot-seat game between two decks (player 0 and player 1). */
  startVersus: (decks: [PlayerDeck, PlayerDeck], seed?: number) => void
  dispatch: (action: Action) => void
  /** Goes back one action. Does nothing when there is nothing to undo. */
  undo: () => void
  /** Redoes the last undone action. Does nothing when there is nothing to redo. */
  redo: () => void
  exit: () => void
}

/** Dev only: reports a card that was created, lost, duplicated or moved to the wrong side, with the action that did it. */
function checkConservation(game: GameState, action: Action): void {
  try {
    assertConservation(game)
  } catch (error) {
    console.error('[playtest] invariant broken after action', action, error)
  }
}

const fresh = (game: GameState | null) => ({ game, past: [], future: [] })

export const usePlaytestStore = create<PlaytestState>((set) => ({
  ...fresh(null),
  start: (entries, seed, name) => set(fresh(createGame(entries, seed ?? randomSeed(), name, defaultAutomation('solo')))),
  startVersus: (decks, seed) => set(fresh(createVersusGame(decks, seed ?? randomSeed(), defaultAutomation('versus')))),
  dispatch: (action) =>
    set((s) => {
      if (!s.game) return s
      const game = reduce(s.game, action)
      // The reducer returns the same reference for a no-op, so subscribers don't re-render and no history is added.
      if (game === s.game) return s
      if (import.meta.env.DEV) checkConservation(game, action)
      // Restart starts a new game, so it starts a new history too.
      if (action.type === 'RESET') return fresh(game)
      return { game, past: [...s.past, s.game].slice(-HISTORY_LIMIT), future: [] }
    }),
  undo: () =>
    set((s) => {
      const previous = s.past.at(-1)
      if (!s.game || !previous) return s
      return { game: previous, past: s.past.slice(0, -1), future: [s.game, ...s.future] }
    }),
  redo: () =>
    set((s) => {
      const next = s.future[0]
      if (!s.game || !next) return s
      return { game: next, past: [...s.past, s.game], future: s.future.slice(1) }
    }),
  exit: () => set(fresh(null)),
}))

/** The current game. Components read the game through this hook so they don't re-render on history changes alone. */
export function usePlaytestGame(): GameState | null {
  return usePlaytestStore((s) => s.game)
}

/** Whether undo and redo would do anything right now. */
export function useHistoryAvailability(): { canUndo: boolean; canRedo: boolean } {
  const canUndo = usePlaytestStore((s) => s.past.length > 0)
  const canRedo = usePlaytestStore((s) => s.future.length > 0)
  return { canUndo, canRedo }
}

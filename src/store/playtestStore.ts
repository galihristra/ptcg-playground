import { create } from 'zustand'
import { assertConservation } from '../lib/playtest/invariants'
import { reduce } from '../lib/playtest/reducer'
import { randomSeed } from '../lib/playtest/rng'
import { createGame, createVersusGame, type PlayerDeck } from '../lib/playtest/setup'
import type { Action, GameState } from '../lib/playtest/types'
import type { DeckEntry } from '../lib/validation'

interface PlaytestState {
  /** The game in progress, or null when no playtest is open. Not persisted: decks persist, games don't. */
  game: GameState | null
  /** Starts a fresh solo game from a deck. The seed is only passed by tests. */
  start: (entries: DeckEntry[], seed?: number, name?: string) => void
  /** Starts a fresh hot-seat game between two decks (player 0 and player 1). */
  startVersus: (decks: [PlayerDeck, PlayerDeck], seed?: number) => void
  dispatch: (action: Action) => void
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

export const usePlaytestStore = create<PlaytestState>((set) => ({
  game: null,
  start: (entries, seed, name) => set({ game: createGame(entries, seed ?? randomSeed(), name) }),
  startVersus: (decks, seed) => set({ game: createVersusGame(decks, seed ?? randomSeed()) }),
  dispatch: (action) =>
    set((s) => {
      if (!s.game) return s
      const game = reduce(s.game, action)
      // The reducer returns the same reference for a no-op, so subscribers don't re-render.
      if (game === s.game) return s
      if (import.meta.env.DEV) checkConservation(game, action)
      return { game }
    }),
  exit: () => set({ game: null }),
}))

/** The current game. Components read the game through this hook so undo/redo can wrap the store later. */
export function usePlaytestGame(): GameState | null {
  return usePlaytestStore((s) => s.game)
}

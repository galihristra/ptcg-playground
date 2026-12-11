import { beforeEach, describe, expect, it, vi } from 'vitest'
import { engineDeck } from '../lib/testUtils'
import { usePlaytestStore } from './playtestStore'

const DECK = engineDeck()
const store = () => usePlaytestStore.getState()

describe('playtestStore', () => {
  beforeEach(() => store().exit())

  it('starts with no game, and dispatch does nothing without one', () => {
    expect(store().game).toBeNull()
    store().dispatch({ type: 'DRAW', count: 1 })
    expect(store().game).toBeNull()
  })

  it('start creates a setup-phase game with the opening hand drawn', () => {
    store().start(DECK, 5)
    expect(store().game).toMatchObject({ phase: 'setup', turn: 0 })
    expect(store().game?.players[0].hand).toHaveLength(7)
  })

  it('is reproducible with a seed and random without one', () => {
    store().start(DECK, 5)
    const first = store().game
    store().start(DECK, 5)
    expect(store().game).toEqual(first)
    store().start(DECK)
    const a = store().game?.rng
    store().start(DECK)
    expect(store().game?.rng).not.toBe(a)
  })

  it('dispatch runs the reducer', () => {
    store().start(DECK, 5)
    store().dispatch({ type: 'START_GAME', goingFirst: true })
    store().dispatch({ type: 'DRAW', count: 2 })
    expect(store().game).toMatchObject({ phase: 'playing', turn: 1 })
    expect(store().game?.players[0].hand).toHaveLength(9)
  })

  it('keeps the same state object for a no-op action', () => {
    store().start(DECK, 5)
    const before = store()
    store().dispatch({ type: 'END_TURN' })
    expect(store()).toBe(before)
  })

  it('in dev, logs a broken card invariant with the action that caused it', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    store().start(DECK, 5)
    store().dispatch({ type: 'DRAW', count: 1 })
    expect(error).not.toHaveBeenCalled()

    const game = store().game!
    usePlaytestStore.setState({ game: { ...game, initialUids: [...game.initialUids, 'ghost'] } })
    store().dispatch({ type: 'DRAW', count: 1 })
    expect(error).toHaveBeenCalledWith('[playtest] invariant broken after action', { type: 'DRAW', count: 1 }, expect.any(Error))
    error.mockRestore()
  })

  it('exit clears the game', () => {
    store().start(DECK, 5)
    store().exit()
    expect(store().game).toBeNull()
  })
})

describe('playtestStore versus', () => {
  beforeEach(() => store().exit())

  it('startVersus creates a two-player setup game, reproducible with a seed', () => {
    const decks: Parameters<ReturnType<typeof store>['startVersus']>[0] = [
      { name: 'A', entries: DECK },
      { name: 'B', entries: DECK },
    ]
    store().startVersus(decks, 4)
    const first = store().game
    expect(first).toMatchObject({ mode: 'versus', phase: 'setup' })
    expect(first?.players.map((p) => p.hand.length)).toEqual([7, 7])
    store().startVersus(decks, 4)
    expect(store().game).toEqual(first)
  })
})

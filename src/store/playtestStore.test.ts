import { beforeEach, describe, expect, it, vi } from 'vitest'
import { engineDeck } from '../lib/testUtils'
import { HISTORY_LIMIT, usePlaytestStore } from './playtestStore'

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
    // 7 in the opening hand, 1 from the automatic turn draw, 2 drawn.
    expect(store().game?.players[0].hand).toHaveLength(10)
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

describe('playtestStore undo and redo', () => {
  beforeEach(() => store().exit())

  const started = () => {
    store().start(DECK, 5)
    store().dispatch({ type: 'START_GAME', goingFirst: true })
  }

  it('undo goes back one action and redo replays it', () => {
    started()
    const before = store().game
    store().dispatch({ type: 'DRAW', count: 1 })
    const after = store().game
    store().undo()
    expect(store().game).toBe(before)
    expect(store().future).toEqual([after])
    store().redo()
    expect(store().game).toBe(after)
    expect(store().future).toEqual([])
  })

  it('undoes several actions in order, back to the start of the game', () => {
    store().start(DECK, 5)
    const setup = store().game
    store().dispatch({ type: 'START_GAME', goingFirst: true })
    store().dispatch({ type: 'DRAW', count: 1 })
    store().dispatch({ type: 'END_TURN' })
    expect(store().past).toHaveLength(3)
    store().undo()
    store().undo()
    store().undo()
    expect(store().game).toBe(setup)
    expect(store().past).toEqual([])
  })

  it('a new action after undo clears what could be redone', () => {
    started()
    store().dispatch({ type: 'DRAW', count: 1 })
    store().undo()
    store().dispatch({ type: 'FLIP_COIN' })
    expect(store().future).toEqual([])
    const now = store().game
    store().redo()
    expect(store().game).toBe(now)
  })

  it('undo and redo do nothing when there is nothing to undo or redo', () => {
    started()
    store().undo()
    const before = store()
    store().undo()
    expect(store()).toBe(before)
    store().redo()
    store().redo()
    expect(store().future).toEqual([])
    const done = store()
    store().redo()
    expect(store()).toBe(done)
  })

  it('a no-op action adds no history', () => {
    store().start(DECK, 5)
    store().dispatch({ type: 'END_TURN' })
    expect(store().past).toEqual([])
  })

  it(`keeps at most ${HISTORY_LIMIT} earlier states`, () => {
    started()
    for (let i = 0; i < HISTORY_LIMIT + 20; i++) store().dispatch({ type: 'FLIP_COIN' })
    expect(store().past).toHaveLength(HISTORY_LIMIT)
  })

  it('restart, starting a new game and exiting clear the history', () => {
    started()
    store().dispatch({ type: 'DRAW', count: 1 })
    store().undo()
    store().dispatch({ type: 'RESET' })
    expect(store().past).toEqual([])
    expect(store().future).toEqual([])

    started()
    store().start(DECK, 6)
    expect(store().past).toEqual([])
    started()
    store().exit()
    expect(store().past).toEqual([])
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

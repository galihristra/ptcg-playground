// @vitest-environment node
// Phase 1 of the improvement plan: the mulligan bonus draw, Prize cards after a Knock Out, and the end of the game.
import { describe, expect, it } from 'vitest'
import { engineDeck } from '../testUtils'
import { assertConservation } from './invariants'
import { reduce } from './reducer'
import { gameResult, needsPromotion } from './selectors'
import { createGame, createVersusGame } from './setup'
import { patchPlayer } from './testGame'
import type { Action, GameState, PokemonInPlay } from './types'
import { computeWarnings } from './warnings'

const DECK = engineDeck()
const run = (state: GameState, ...actions: Action[]) => {
  const next = actions.reduce(reduce, state)
  assertConservation(next)
  return next
}
const lastLog = (state: GameState) => state.log[state.log.length - 1].text
const versusSetup = (seed = 3) => createVersusGame([{ name: 'Alpha', entries: DECK }, { name: 'Beta', entries: DECK }], seed)

function cardOf(state: GameState, player: number, name: string): string {
  const p = state.players[player]
  const card = [...p.hand, ...p.deck].find((c) => c.card.name === name)
  if (!card) throw new Error(`No ${name} for player ${player}`)
  return card.uid
}

/** Each player has a Seedling Active and a Pebble on the Bench, after the given setup actions. Player 0 goes first. */
function started(...setupActions: Action[]): GameState {
  let state = run(versusSetup(), ...setupActions)
  for (const player of [0, 1]) {
    state = run(state, { type: 'MOVE', uid: cardOf(state, player, 'Seedling'), to: 'active' }, { type: 'MOVE', uid: cardOf(state, player, 'Pebble'), to: 'bench' })
  }
  return run(state, { type: 'START_GAME', goingFirst: true })
}

/** Renames the top card of a Pokémon in play, e.g. to make it an ex. The uid stays, so conservation holds. */
function rename(state: GameState, player: number, name: string): GameState {
  const active = state.players[player].active!
  const top = active.stack[active.stack.length - 1]
  const renamed: PokemonInPlay = { ...active, stack: [...active.stack.slice(0, -1), { ...top, card: { ...top.card, name } }] }
  return patchPlayer(state, { active: renamed }, player)
}

/** Moves every card of a player's deck to their discard pile. */
function emptyDeck(state: GameState, player: number): GameState {
  return run(state, ...state.players[player].deck.map((c): Action => ({ type: 'MOVE', uid: c.uid, to: 'discard' })))
}

describe('mulligan bonus', () => {
  it('gives each player the number of mulligans the opponent took, one-sided', () => {
    const state = started({ type: 'MULLIGAN', player: 1 }, { type: 'MULLIGAN', player: 1 })
    expect(state.players.map((p) => p.mulliganBonus)).toEqual([2, 0])
  })

  it('gives each player the number of mulligans the opponent took, two-sided', () => {
    const state = started({ type: 'MULLIGAN', player: 0 }, { type: 'MULLIGAN', player: 1 }, { type: 'MULLIGAN', player: 1 })
    expect(state.players.map((p) => p.mulliganBonus)).toEqual([2, 1])
  })

  it('is 0 in solo', () => {
    const state = run(createGame(DECK, 3), { type: 'MULLIGAN' }, { type: 'START_GAME', goingFirst: true })
    expect(state.players[0].mulliganBonus).toBe(0)
  })

  it('draws part of the bonus and keeps the rest', () => {
    const state = started({ type: 'MULLIGAN', player: 1 }, { type: 'MULLIGAN', player: 1 })
    const after = run(state, { type: 'DRAW_MULLIGAN_BONUS', player: 0, count: 1 })
    expect(after.players[0].hand).toHaveLength(state.players[0].hand.length + 1)
    expect(after.players[0].mulliganBonus).toBe(1)
    expect(lastLog(after)).toBe("Drew 1 extra card for the opponent's mulligans.")
    // The extra cards are not the turn's draw.
    expect(after.players[0].turnCounts.cardsDrawn).toBe(0)
  })

  it('never draws more than the bonus', () => {
    const state = started({ type: 'MULLIGAN', player: 1 }, { type: 'MULLIGAN', player: 1 })
    const after = run(state, { type: 'DRAW_MULLIGAN_BONUS', player: 0, count: 5 })
    expect(after.players[0].hand).toHaveLength(state.players[0].hand.length + 2)
    expect(after.players[0].mulliganBonus).toBe(0)
    expect(run(after, { type: 'DRAW_MULLIGAN_BONUS', player: 0, count: 1 })).toBe(after)
  })

  it('skips the rest with a count of 0', () => {
    const state = started({ type: 'MULLIGAN', player: 1 })
    const after = run(state, { type: 'DRAW_MULLIGAN_BONUS', player: 0, count: 0 })
    expect(after.players[0].hand).toBe(state.players[0].hand)
    expect(after.players[0].mulliganBonus).toBe(0)
    expect(lastLog(after)).toBe('Chose not to draw the extra card.')
  })

  it('stops when the deck runs out', () => {
    const base = started({ type: 'MULLIGAN', player: 1 }, { type: 'MULLIGAN', player: 1 }, { type: 'MULLIGAN', player: 1 })
    const p = base.players[0]
    const state = run(base, ...p.deck.slice(1).map((c): Action => ({ type: 'MOVE', uid: c.uid, to: 'discard' })))
    const after = run(state, { type: 'DRAW_MULLIGAN_BONUS', player: 0, count: 3 })
    expect(after.players[0].deck).toEqual([])
    expect(after.players[0].mulliganBonus).toBe(0)
    expect(lastLog(after)).toBe('Drew 1 of 3 extra cards: the deck is now empty.')
  })

  it('ignores bad input', () => {
    const state = started({ type: 'MULLIGAN', player: 1 })
    expect(reduce(state, { type: 'DRAW_MULLIGAN_BONUS', player: 1, count: 1 })).toBe(state)
    expect(reduce(state, { type: 'DRAW_MULLIGAN_BONUS', player: 0, count: -1 })).toBe(state)
    expect(reduce(state, { type: 'DRAW_MULLIGAN_BONUS', player: 5, count: 1 })).toBe(state)
  })
})

describe('Prize cards after a Knock Out', () => {
  it('owes the opponent 1 Prize card for a plain Pokémon, 2 for an ex and 3 for a Mega Evolution ex', () => {
    const state = started()
    const ko = (s: GameState) => run(s, { type: 'KNOCK_OUT', target: s.players[1].active!.id }).players[0].pendingPrizes
    expect(ko(state)).toBe(1)
    expect(ko(rename(state, 1, 'Seedling ex'))).toBe(2)
    expect(ko(rename(state, 1, 'Mega Seedling ex'))).toBe(3)
    expect(run(state, { type: 'KNOCK_OUT', target: state.players[1].active!.id }).players[1].pendingPrizes).toBe(0)
  })

  it('adds up over several Knock Outs', () => {
    const state = started()
    const after = run(state, { type: 'KNOCK_OUT', target: state.players[1].active!.id }, { type: 'KNOCK_OUT', target: state.players[1].bench[0].id })
    expect(after.players[0].pendingPrizes).toBe(2)
  })

  it('owes nothing for a Knock Out during setup', () => {
    let state = versusSetup()
    state = run(state, { type: 'MOVE', uid: cardOf(state, 1, 'Seedling'), to: 'active' })
    const after = run(state, { type: 'KNOCK_OUT', target: state.players[1].active!.id })
    expect(after.players.map((p) => p.pendingPrizes)).toEqual([0, 0])
  })

  it('owes the single player in solo', () => {
    let state = createGame(DECK, 3)
    state = run(state, { type: 'MOVE', uid: cardOf(state, 0, 'Seedling'), to: 'active' }, { type: 'START_GAME', goingFirst: true })
    const after = run(state, { type: 'KNOCK_OUT', target: state.players[0].active!.id })
    expect(after.players[0].pendingPrizes).toBe(1)
    expect(lastLog(after)).toBe('Seedling was Knocked Out (1 card discarded).')
  })

  it('TAKE_PRIZE lowers what is owed, but not below 0', () => {
    const state = run(started(), { type: 'KNOCK_OUT', target: 'p4' })
    const [a, b] = state.players[0].prizes
    const one = run(state, { type: 'TAKE_PRIZE', uid: a.uid })
    expect(one.players[0].pendingPrizes).toBe(0)
    const two = run(one, { type: 'TAKE_PRIZE', uid: b.uid })
    expect(two.players[0]).toMatchObject({ pendingPrizes: 0, prizesTaken: 2 })
  })

  it('TAKE_PENDING_PRIZES takes what is owed from the top of the Prize cards in one step', () => {
    const state = run(rename(started(), 1, 'Seedling ex'), { type: 'KNOCK_OUT', target: 'p3' })
    const top = state.players[0].prizes.slice(0, 2).map((c) => c.uid)
    const after = run(state, { type: 'TAKE_PENDING_PRIZES', player: 0 })
    expect(after.players[0]).toMatchObject({ pendingPrizes: 0, prizesTaken: 2 })
    expect(after.players[0].hand.slice(-2).map((c) => c.uid)).toEqual(top)
    expect(lastLog(after)).toMatch(/^Took 2 Prize cards: .+\. 4 Prize cards left\.$/)
    expect(reduce(after, { type: 'TAKE_PENDING_PRIZES', player: 0 })).toBe(after)
  })

  it('TAKE_PENDING_PRIZES takes only the Prize cards that are left', () => {
    const base = run(rename(started(), 1, 'Mega Seedling ex'), { type: 'KNOCK_OUT', target: 'p3' })
    const state = run(base, ...base.players[0].prizes.slice(0, 5).map((c): Action => ({ type: 'TAKE_PRIZE', uid: c.uid })))
    // 5 taken (3 owed, then 2 more), so nothing is owed and 1 is left. Owe 3 again.
    const owed = patchPlayer(state, { pendingPrizes: 3 })
    const after = run(owed, { type: 'TAKE_PENDING_PRIZES', player: 0 })
    expect(after.players[0]).toMatchObject({ pendingPrizes: 0, prizesTaken: 6, prizes: [] })
  })

  it('SKIP_PENDING_PRIZES forgets what is owed', () => {
    const state = run(started(), { type: 'KNOCK_OUT', target: 'p4' })
    const after = run(state, { type: 'SKIP_PENDING_PRIZES', player: 0 })
    expect(after.players[0]).toMatchObject({ pendingPrizes: 0, prizesTaken: 0 })
    expect(lastLog(after)).toBe('Did not take the 1 Prize card from the Knock Out.')
    expect(reduce(after, { type: 'SKIP_PENDING_PRIZES', player: 0 })).toBe(after)
  })

  it('warns while Prize cards are owed', () => {
    const state = run(started(), { type: 'KNOCK_OUT', target: 'p4' })
    expect(computeWarnings(state)).toContainEqual(expect.objectContaining({ player: 0, code: 'prizes-not-taken' }))
    const ended = run(state, { type: 'END_TURN' })
    expect(computeWarnings(ended).filter((w) => w.code === 'prizes-not-taken')).toHaveLength(1)
    const taken = run(state, { type: 'TAKE_PENDING_PRIZES', player: 0 })
    expect(computeWarnings(taken).some((w) => w.code === 'prizes-not-taken')).toBe(false)
  })

  it('needsPromotion is true when the Active Spot is empty and the Bench is not', () => {
    const state = started()
    expect(needsPromotion(state, 1)).toBe(false)
    const ko = run(state, { type: 'KNOCK_OUT', target: state.players[1].active!.id })
    expect(needsPromotion(ko, 1)).toBe(true)
    expect(needsPromotion(ko, 0)).toBe(false)
    expect(needsPromotion(run(ko, { type: 'PROMOTE', benchTarget: ko.players[1].bench[0].id }), 1)).toBe(false)
    expect(needsPromotion(run(ko, { type: 'KNOCK_OUT', target: ko.players[1].bench[0].id }), 1)).toBe(false)
    expect(needsPromotion(versusSetup(), 0)).toBe(false)
  })
})

describe('gameResult', () => {
  it('is null during setup and a normal game', () => {
    expect(gameResult(versusSetup())).toBeNull()
    expect(gameResult(started())).toBeNull()
  })

  it('a player who took all their Prize cards wins', () => {
    const state = started()
    const after = run(state, ...state.players[1].prizes.map((c): Action => ({ type: 'TAKE_PRIZE', uid: c.uid })))
    expect(gameResult(after)).toEqual({ winner: 1, reasons: ['prizes'] })
    // Derived: putting a Prize card back clears it.
    const undone = run(after, { type: 'MOVE', uid: after.players[1].hand.at(-1)!.uid, to: 'prizes' })
    expect(gameResult(undone)).toBeNull()
  })

  it('a player wins when the opponent has no Pokémon in play', () => {
    const state = started()
    const after = run(state, { type: 'KNOCK_OUT', target: state.players[1].active!.id }, { type: 'KNOCK_OUT', target: state.players[1].bench[0].id })
    expect(gameResult(after)).toEqual({ winner: 0, reasons: ['no-pokemon'] })
  })

  it('a player wins when the opponent starts their turn with an empty deck', () => {
    const state = emptyDeck(started(), 1)
    // Still player 0's turn: player 1 has not had to draw yet.
    expect(gameResult(state)).toBeNull()
    expect(gameResult(run(state, { type: 'END_TURN' }))).toEqual({ winner: 0, reasons: ['deck-out'] })
  })

  it('no deck-out once the turn’s draw happened', () => {
    const base = run(started(), { type: 'END_TURN' })
    const last = base.players[1].deck.at(-1)!
    const state = run(base, ...base.players[1].deck.slice(0, -1).map((c): Action => ({ type: 'MOVE', uid: c.uid, to: 'discard' })))
    expect(state.players[1].deck.map((c) => c.uid)).toEqual([last.uid])
    expect(gameResult(run(state, { type: 'DRAW', count: 1 }))).toBeNull()
  })

  it('is a draw when both players win at once', () => {
    const state = started()
    const takeAll = (s: GameState, player: number) => run(s, ...s.players[player].prizes.map((c): Action => ({ type: 'TAKE_PRIZE', uid: c.uid })))
    const after = takeAll(takeAll(state, 0), 1)
    expect(gameResult(after)).toEqual({ winner: null, reasons: ['prizes'] })
  })

  it('in solo, only Prize cards and deck-out apply', () => {
    let state = createGame(DECK, 3)
    state = run(state, { type: 'START_GAME', goingFirst: true })
    // No Pokémon in play is not a loss in solo.
    expect(gameResult(state)).toBeNull()
    const won = run(state, ...state.players[0].prizes.map((c): Action => ({ type: 'TAKE_PRIZE', uid: c.uid })))
    expect(gameResult(won)).toEqual({ winner: 0, reasons: ['prizes'] })
    const decked = run(emptyDeck(state, 0), { type: 'END_TURN' })
    expect(gameResult(decked)).toEqual({ winner: null, reasons: ['deck-out'] })
  })
})

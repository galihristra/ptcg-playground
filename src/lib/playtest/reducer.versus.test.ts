// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { actionsFor } from '../../features/playtest/cardActions'
import { engineDeck } from '../testUtils'
import { assertConservation, collectUids } from './invariants'
import { reduce } from './reducer'
import { currentPlayer, locate, ownTurn, stadiumInPlay } from './selectors'
import { createVersusGame, ownerOfUid } from './setup'
import { patchPlayer } from './testGame'
import type { Action, GameState } from './types'
import { computeWarnings } from './warnings'

// Both players use the same list on purpose: identical card ids must still give distinct cards.
const DECK = engineDeck()
const run = (state: GameState, ...actions: Action[]) => {
  const next = actions.reduce(reduce, state)
  assertConservation(next)
  return next
}
const lastLog = (state: GameState) => state.log[state.log.length - 1]
const setup = (seed = 3) => createVersusGame([{ name: 'Alpha', entries: DECK }, { name: 'Beta', entries: DECK }], seed)

/** The uid of a free copy of `name` on a player's side (hand first, then deck). */
function cardOf(state: GameState, player: number, name: string, skip: string[] = []): string {
  const p = state.players[player]
  const card = [...p.hand, ...p.deck].find((c) => c.card.name === name && !skip.includes(c.uid))
  if (!card) throw new Error(`No ${name} for player ${player}`)
  return card.uid
}

/** A started game: each player has a Seedling Active and a Pebble on the Bench. Player 0 goes first. */
function started(goingFirst = true): GameState {
  let state = setup()
  for (const player of [0, 1]) {
    state = run(state, { type: 'MOVE', uid: cardOf(state, player, 'Seedling'), to: 'active' }, { type: 'MOVE', uid: cardOf(state, player, 'Pebble'), to: 'bench' })
  }
  return run(state, { type: 'START_GAME', goingFirst })
}

describe('createVersusGame', () => {
  it('deals both decks with an opening hand each, and prefixes player 1 uids', () => {
    const game = setup()
    expect(game).toMatchObject({ mode: 'versus', phase: 'setup', turn: 0 })
    expect(game.players.map((p) => p.name)).toEqual(['Alpha', 'Beta'])
    expect(game.players.map((p) => p.hand.length)).toEqual([7, 7])
    expect(game.players.map((p) => p.deck.length)).toEqual([53, 53])
    expect(game.players[0].hand.every((c) => ownerOfUid(c.uid) === 0)).toBe(true)
    expect(game.players[1].hand.every((c) => c.uid.startsWith('b:'))).toBe(true)
    expect(game.initialUids).toHaveLength(120)
    expect(new Set(collectUids(game)).size).toBe(120)
    expect(game.log.map((e) => e.player)).toEqual([0, 1])
    assertConservation(game)
  })

  it('is deterministic for a seed, and the two decks are shuffled differently', () => {
    expect(setup(9)).toEqual(setup(9))
    const game = setup(9)
    const names = (p: number) => game.players[p].deck.map((c) => c.card.name).join()
    expect(names(0)).not.toBe(names(1))
  })
})

describe('versus setup', () => {
  it('mulligans only the named player', () => {
    const before = setup()
    const after = run(before, { type: 'MULLIGAN', player: 1 })
    expect(after.players[1].mulligans).toBe(1)
    expect(after.players[0]).toBe(before.players[0])
    expect(lastLog(after)).toMatchObject({ player: 1, text: 'Mulligan 1: shuffled the hand into the deck and drew 7.' })
    expect(reduce(before, { type: 'MULLIGAN', player: 2 })).toBe(before)
  })

  it("places an opening Pokémon on its owner's side", () => {
    let state = setup()
    const uid = cardOf(state, 1, 'Seedling')
    state = run(state, { type: 'MOVE', uid, to: 'hand' })
    const after = run(state, { type: 'PLACE_OPENING', active: uid, bench: [] })
    expect(after.players[1].active?.stack[0].uid).toBe(uid)
    expect(after.players[0].active).toBeNull()
  })

  it('starts with prizes for both, sets who goes first, and notes extra draws for mulligans', () => {
    let state = setup()
    state = run(state, { type: 'MULLIGAN', player: 1 }, { type: 'MULLIGAN', player: 1 })
    const after = run(state, { type: 'START_GAME', goingFirst: false })
    expect(after.players.map((p) => p.prizes.length)).toEqual([6, 6])
    expect(after.players.map((p) => p.goingFirst)).toEqual([false, true])
    expect(currentPlayer(after)).toBe(1)
    const texts = after.log.slice(-2).map((e) => e.text)
    expect(texts[0]).toBe('Game started. Beta goes first. Both players set 6 Prize cards. Turn 1.')
    expect(texts[1]).toBe('Beta took 2 mulligans: Alpha may draw up to 2 extra cards.')
  })
})

describe('turns', () => {
  it('alternates players and counts each player’s own turns', () => {
    const t1 = started()
    expect([currentPlayer(t1), ownTurn(t1, 0), ownTurn(t1, 1)]).toEqual([0, 1, 0])
    const t2 = run(t1, { type: 'END_TURN' })
    expect([currentPlayer(t2), ownTurn(t2, 0), ownTurn(t2, 1)]).toEqual([1, 1, 1])
    expect(lastLog(t2)).toEqual({ n: t2.log.length, text: 'Turn 2.', player: 1 })
    const t3 = run(t2, { type: 'END_TURN' })
    expect([currentPlayer(t3), ownTurn(t3, 0), ownTurn(t3, 1)]).toEqual([0, 2, 1])
  })

  it('draws for the player whose turn it is, unless a player is named', () => {
    const t2 = run(started(), { type: 'END_TURN' })
    const drew = run(t2, { type: 'DRAW', count: 1 })
    expect(drew.players[1].hand.length).toBe(t2.players[1].hand.length + 1)
    expect(drew.players[0]).toBe(t2.players[0])
    const extra = run(t2, { type: 'DRAW', count: 2, player: 0 })
    expect(extra.players[0].hand.length).toBe(t2.players[0].hand.length + 2)
  })

  it('resets both players’ turn counters at the end of a turn', () => {
    const state = patchPlayer(started(), { turnCounts: { energyAttached: 1, supportersPlayed: 1, retreats: 0, stadiumsPlayed: 0, sameNameStadiums: 0, cardsDrawn: 0, attackBonuses: [] } })
    const after = run(state, { type: 'END_TURN' })
    expect(after.players.every((p) => p.turnCounts.energyAttached === 0 && p.turnCounts.supportersPlayed === 0)).toBe(true)
  })
})

describe('acting on the other side', () => {
  it('damages and Knocks Out the opponent’s Pokémon, sending the cards to their discard pile', () => {
    const state = started()
    const target = state.players[1].active!
    const hit = run(state, { type: 'ADD_DAMAGE', target: target.id, amount: 60 })
    expect(hit.players[1].active?.damage).toBe(60)
    expect(lastLog(hit).player).toBe(1)
    const ko = run(hit, { type: 'KNOCK_OUT', target: target.id })
    expect(ko.players[1].active).toBeNull()
    expect(ko.players[1].discard.map((c) => c.uid)).toEqual(target.stack.map((c) => c.uid))
    expect(ko.players[0].discard).toEqual([])
  })

  it('takes a Prize card into its owner’s hand', () => {
    const state = started()
    const prize = state.players[0].prizes[0]
    const after = run(state, { type: 'TAKE_PRIZE', uid: prize.uid })
    expect(after.players[0].hand.at(-1)?.uid).toBe(prize.uid)
    expect(after.players[0].prizesTaken).toBe(1)
    expect(after.players[1].prizesTaken).toBe(0)
  })

  it('will not attach or evolve across sides', () => {
    let state = started()
    const energy = cardOf(state, 0, 'Grass Energy')
    const sprout = cardOf(state, 0, 'Sprout')
    state = run(state, { type: 'MOVE', uid: energy, to: 'hand' }, { type: 'MOVE', uid: sprout, to: 'hand' })
    const theirs = state.players[1].active!.id
    expect(reduce(state, { type: 'ATTACH', uid: energy, target: theirs })).toBe(state)
    expect(reduce(state, { type: 'EVOLVE', uid: sprout, target: theirs })).toBe(state)
  })

  it("switches the opponent's Active Pokémon (Boss's Orders) without counting a retreat", () => {
    const state = started()
    const [oldActive, benched] = [state.players[1].active!, state.players[1].bench[0]]
    const after = run(state, { type: 'SWITCH', benchTarget: benched.id })
    expect(after.players[1].active?.id).toBe(benched.id)
    expect(after.players[1].bench[0].id).toBe(oldActive.id)
    expect(after.players.map((p) => p.turnCounts.retreats)).toEqual([0, 0])
    expect(after.players[0]).toBe(state.players[0])
  })

  it('offers "Switch to Active" for the opponent’s Bench and a retreat for your own', () => {
    const state = started()
    expect(actionsFor(state, state.players[1].bench[0].stack[0].uid, 0)[0]).toMatchObject({ run: { type: 'SWITCH' } })
    expect(actionsFor(state, state.players[0].bench[0].stack[0].uid, 0)[0]).toMatchObject({ run: { type: 'RETREAT' } })
  })
})

describe('the shared Stadium spot', () => {
  it("replaces the opponent's Stadium and discards it to the opponent's pile", () => {
    let state = started()
    const mine = cardOf(state, 0, 'Arena')
    const theirs = cardOf(state, 1, 'Arena')
    state = run(state, { type: 'MOVE', uid: mine, to: 'hand' }, { type: 'MOVE', uid: theirs, to: 'hand' })
    const first = run(state, { type: 'PLAY_TRAINER', uid: mine })
    const second = run(first, { type: 'END_TURN' }, { type: 'PLAY_TRAINER', uid: theirs })
    expect(stadiumInPlay(second)).toMatchObject({ owner: 1, card: { uid: theirs } })
    expect(second.players[0].stadium).toBeNull()
    expect(second.players[0].discard.map((c) => c.uid)).toEqual([mine])
    // Same name as the Stadium in play: player 1 gets the warning.
    expect(computeWarnings(second).find((w) => w.code === 'duplicate-stadium-name')?.player).toBe(1)
  })
})

describe('warnings per player', () => {
  it('does not flag a Supporter on the second player’s first turn', () => {
    let state = run(started(), { type: 'END_TURN' })
    const research = cardOf(state, 1, 'Research')
    state = run(state, { type: 'MOVE', uid: research, to: 'hand' }, { type: 'PLAY_TRAINER', uid: research })
    expect(computeWarnings(state).map((w) => w.code)).not.toContain('supporter-first-turn')
  })

  it('flags evolving on the second player’s first turn (game turn 2), not on their second', () => {
    const evolveOnTurn = (endTurns: number) => {
      let state = started()
      for (let i = 0; i < endTurns; i++) state = run(state, { type: 'END_TURN' })
      const sprout = cardOf(state, 1, 'Sprout')
      return run(state, { type: 'EVOLVE', uid: sprout, target: state.players[1].active!.id })
    }
    const early = computeWarnings(evolveOnTurn(1)).find((w) => w.code === 'evolve-same-turn')
    expect(early).toMatchObject({ player: 1 })
    expect(computeWarnings(evolveOnTurn(3)).map((w) => w.code)).not.toContain('evolve-same-turn')
  })
})

describe('versus RESET and invariants', () => {
  it('rebuilds a versus game from both decks', () => {
    const state = run(started(), { type: 'DRAW', count: 3 })
    const fresh = reduce(state, { type: 'RESET', seed: 11 })
    expect(fresh).toEqual(createVersusGame([{ name: 'Alpha', entries: DECK }, { name: 'Beta', entries: DECK }], 11))
  })

  it('assertConservation catches a card on the wrong side', () => {
    const state = started()
    const stray = state.players[1].hand[0]
    const moved = patchPlayer(patchPlayer(state, { hand: state.players[1].hand.slice(1) }, 1), { hand: [...state.players[0].hand, stray] })
    expect(() => assertConservation(moved)).toThrow(/ownership broken: player 0 holds \[b:/)
    expect(locate(moved, stray.uid)?.owner).toBe(0)
  })
})

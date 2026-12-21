// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { basicEnergy, entry, pokemon } from '../testUtils'
import type { DeckEntry } from '../validation'
import { assertConservation } from './invariants'
import { reduce } from './reducer'
import { gameResult } from './selectors'
import { MANUAL_AUTOMATION, createGame, createVersusGame, defaultAutomation } from './setup'
import type { Action, Automation, GameState, PokemonInPlay } from './types'

const STRIKER = pokemon('Striker', { hp: 70, types: ['Fire'], attacks: [{ name: 'Ember', cost: ['Fire'], damage: 30 }] })
const SOAKER = pokemon('Soaker', { hp: 60, types: ['Water'], attacks: [{ name: 'Splash', cost: ['Water'], damage: 20 }] })
const DECK: DeckEntry[] = [entry(STRIKER, 4), entry(SOAKER, 4), entry(basicEnergy('Fire Energy'), 52)]
const ALL_ON: Automation = { turnDraw: true, checkup: true, knockOuts: true, confusion: true }

const run = (state: GameState, ...actions: Action[]) => {
  const next = actions.reduce(reduce, state)
  assertConservation(next)
  return next
}
const logTexts = (state: GameState) => state.log.map((e) => e.text)
const since = (before: GameState, after: GameState) => logTexts(after).slice(before.log.length)

function cardOf(state: GameState, player: number, name: string): string {
  const p = state.players[player]
  const card = [...p.hand, ...p.deck].find((c) => c.card.name === name)
  if (!card) throw new Error(`No ${name} for player ${player}`)
  return card.uid
}

/** Versus with Striker Active for player 0 (going first) and Soaker Active for player 1, on turn 1. */
function versus(automation: Automation = ALL_ON, seed = 5): GameState {
  let state = createVersusGame([{ name: 'Alpha', entries: DECK }, { name: 'Beta', entries: DECK }], seed, automation)
  state = run(state, { type: 'MOVE', uid: cardOf(state, 0, 'Striker'), to: 'active' }, { type: 'MOVE', uid: cardOf(state, 1, 'Soaker'), to: 'active' })
  return run(state, { type: 'START_GAME', goingFirst: true })
}

/** Replaces fields of a player's Active Pokémon, for building positions. */
function patchActive(state: GameState, player: number, patch: Partial<PokemonInPlay>): GameState {
  return { ...state, players: state.players.map((p, i) => (i === player && p.active ? { ...p, active: { ...p.active, ...patch } } : p)) }
}

describe('automation settings', () => {
  it('the engine defaults to manual play, except Knock Outs', () => {
    expect(createGame(DECK, 1).automation).toEqual(MANUAL_AUTOMATION)
    expect(MANUAL_AUTOMATION).toEqual({ turnDraw: false, checkup: false, knockOuts: true, confusion: false })
  })

  it('the app defaults turn everything on, except Checkup in solo', () => {
    expect(defaultAutomation('versus')).toEqual(ALL_ON)
    expect(defaultAutomation('solo')).toEqual({ ...ALL_ON, checkup: false })
  })

  it('SET_AUTOMATION changes one setting and logs it; setting the same value is a no-op', () => {
    const state = createGame(DECK, 1)
    const after = run(state, { type: 'SET_AUTOMATION', key: 'turnDraw', value: true })
    expect(after.automation.turnDraw).toBe(true)
    expect(logTexts(after).at(-1)).toBe('Automatic turn draw: on.')
    expect(reduce(after, { type: 'SET_AUTOMATION', key: 'turnDraw', value: true })).toBe(after)
  })

  it('RESET keeps the settings', () => {
    const state = run(createGame(DECK, 1, 'P', ALL_ON), { type: 'SET_AUTOMATION', key: 'checkup', value: false })
    expect(run(state, { type: 'RESET' }).automation).toEqual({ ...ALL_ON, checkup: false })
  })
})

describe('automatic turn draw', () => {
  it('the player going first draws on turn 1, and each player draws as their turn starts', () => {
    const manual = versus({ ...ALL_ON, turnDraw: false })
    const state = versus()
    expect(state.players[0].hand).toHaveLength(manual.players[0].hand.length + 1)
    expect(state.players[0].turnCounts.cardsDrawn).toBe(1)
    const next = run(state, { type: 'END_TURN' })
    expect(next.players[1].hand).toHaveLength(manual.players[1].hand.length + 1)
    expect(next.players[1].turnCounts.cardsDrawn).toBe(1)
    expect(since(state, next)).toEqual(['Turn 2.', 'Drew 1 card.'])
  })

  it('in solo, draws on START_GAME and every End turn', () => {
    const state = run(createGame(DECK, 2, 'P', ALL_ON), { type: 'START_GAME', goingFirst: false })
    expect(state.players[0].hand).toHaveLength(8)
    expect(run(state, { type: 'END_TURN' }).players[0].hand).toHaveLength(9)
  })

  it('off: nothing is drawn', () => {
    const state = versus({ ...ALL_ON, turnDraw: false })
    const hand1 = state.players[1].hand.length
    expect(state.players[0].turnCounts.cardsDrawn).toBe(0)
    expect(run(state, { type: 'END_TURN' }).players[1].hand).toHaveLength(hand1)
  })

  it('an empty deck at the start of the turn is a deck-out loss', () => {
    let state = versus()
    state = { ...state, players: state.players.map((p, i) => (i === 1 ? { ...p, hand: [...p.hand, ...p.deck], deck: [] } : p)) }
    const after = run(state, { type: 'END_TURN' })
    expect(logTexts(after).at(-1)).toBe("Can't draw: the deck is empty.")
    expect(gameResult(after)).toEqual({ winner: 0, reasons: ['deck-out'] })
  })
})

describe('automatic Pokémon Checkup', () => {
  it('Poison puts 10 damage on the Pokémon at End turn', () => {
    const state = patchActive(versus(), 1, { poisoned: true })
    const after = run(state, { type: 'END_TURN' })
    expect(after.players[1].active?.damage).toBe(10)
    expect(after.players[1].active?.poisoned).toBe(true)
    expect(since(state, after)[0]).toBe('Pokémon Checkup: Soaker is Poisoned and took 10 damage (10 total).')
  })

  it('Burn puts 20 damage on the Pokémon and flips a coin; heads removes it, tails keeps it', () => {
    const outcomes = new Set<boolean>()
    for (let seed = 1; seed <= 12; seed++) {
      const state = patchActive(versus(ALL_ON, seed), 0, { burned: true })
      const after = run(state, { type: 'END_TURN' })
      expect(after.players[0].active?.damage).toBe(20)
      const healed = !after.players[0].active?.burned
      outcomes.add(healed)
      expect(since(state, after)[0]).toBe(
        `Pokémon Checkup: Striker is Burned and took 20 damage (20 total). Coin flip: ${healed ? 'heads, it is no longer Burned' : 'tails, it is still Burned'}.`,
      )
    }
    expect(outcomes).toEqual(new Set([true, false]))
  })

  it('the same seed gives the same coin flips', () => {
    const state = patchActive(versus(ALL_ON, 9), 0, { condition: 'asleep', conditionSinceTurn: 1 })
    expect(run(state, { type: 'END_TURN' })).toEqual(run(state, { type: 'END_TURN' }))
  })

  it('Asleep: a coin flip, heads wakes the Pokémon', () => {
    const outcomes = new Set<boolean>()
    for (let seed = 1; seed <= 12; seed++) {
      const state = patchActive(versus(ALL_ON, seed), 1, { condition: 'asleep', conditionSinceTurn: 1 })
      const after = run(state, { type: 'END_TURN' })
      const woke = after.players[1].active?.condition === null
      outcomes.add(woke)
      expect(since(state, after)[0]).toBe(`Pokémon Checkup: Soaker is Asleep. Coin flip: ${woke ? 'heads, it woke up' : 'tails, it is still Asleep'}.`)
    }
    expect(outcomes).toEqual(new Set([true, false]))
  })

  it('Paralysis ends at the end of its owner’s next turn', () => {
    // Player 0 (turn 1) Paralyzes player 1's Soaker.
    let state = run(versus(), { type: 'SET_CONDITION', target: 'p2', condition: 'paralyzed' })
    expect(state.players[1].active?.conditionSinceTurn).toBe(1)
    state = run(state, { type: 'END_TURN' })
    expect(state.players[1].active?.condition).toBe('paralyzed') // still Paralyzed during player 1's turn 2
    const after = run(state, { type: 'END_TURN' })
    expect(after.players[1].active?.condition).toBeNull()
    expect(since(state, after)[0]).toBe('Pokémon Checkup: Soaker is no longer Paralyzed.')
  })

  it('Paralysis applied during the owner’s own turn lasts through their next turn', () => {
    let state = run(versus(), { type: 'SET_CONDITION', target: 'p1', condition: 'paralyzed' }, { type: 'END_TURN' })
    expect(state.players[0].active?.condition).toBe('paralyzed')
    state = run(state, { type: 'END_TURN' }, { type: 'END_TURN' })
    expect(state.players[0].active?.condition).toBeNull()
  })

  it('Poison and Burn together are both applied, and a Pokémon reaching its HP is Knocked Out', () => {
    const state = patchActive(versus(), 1, { poisoned: true, burned: true, damage: 30 })
    const after = run(state, { type: 'END_TURN' })
    expect(after.players[1].active).toBeNull()
    expect(after.players[0].pendingPrizes).toBe(1)
    expect(since(state, after)).toContain('Soaker was Knocked Out (1 card discarded).')
  })

  it('off: End turn leaves the markers alone, and POKEMON_CHECKUP runs it by hand', () => {
    const state = patchActive(versus({ ...ALL_ON, checkup: false }), 1, { poisoned: true })
    const ended = run(state, { type: 'END_TURN' })
    expect(ended.players[1].active?.damage).toBe(0)
    const checked = run(ended, { type: 'POKEMON_CHECKUP' })
    expect(checked.players[1].active?.damage).toBe(10)
  })

  it('POKEMON_CHECKUP with nothing to check says so; before the game it does nothing', () => {
    const state = versus()
    expect(logTexts(run(state, { type: 'POKEMON_CHECKUP' })).at(-1)).toBe('Pokémon Checkup: nothing to check.')
    const setup = createGame(DECK, 1)
    expect(reduce(setup, { type: 'POKEMON_CHECKUP' })).toBe(setup)
  })
})

describe('automatic Knock Outs', () => {
  it('adding damage up to the HP Knocks Out the Pokémon', () => {
    const state = run(versus(), { type: 'ADD_DAMAGE', target: 'p2', amount: 50 })
    expect(state.players[1].active?.damage).toBe(50)
    const after = run(state, { type: 'ADD_DAMAGE', target: 'p2', amount: 10 })
    expect(after.players[1].active).toBeNull()
    expect(after.players[0].pendingPrizes).toBe(1)
  })

  it('off: damage can go past the HP, and attacks don’t Knock Out either', () => {
    const state = versus({ ...ALL_ON, knockOuts: false })
    expect(run(state, { type: 'ADD_DAMAGE', target: 'p2', amount: 100 }).players[1].active?.damage).toBe(100)
    const attacked = run(state, { type: 'END_TURN' }, { type: 'END_TURN' }, { type: 'ATTACK', index: 0, damage: 60 })
    expect(attacked.players[1].active?.damage).toBe(60)
  })
})

describe('automatic Confusion coin flip', () => {
  /** Player 0's turn 3 with a Confused Striker. */
  const confused = (seed: number, automation = ALL_ON) => patchActive(run(versus(automation, seed), { type: 'END_TURN' }, { type: 'END_TURN' }), 0, { condition: 'confused', conditionSinceTurn: 2 })

  it('heads: the attack goes ahead; tails: it fails and the attacker takes 30 damage', () => {
    const outcomes = new Set<boolean>()
    for (let seed = 1; seed <= 12; seed++) {
      const state = confused(seed)
      const after = run(state, { type: 'ATTACK', index: 0, damage: 30 })
      const log = since(state, after)
      const heads = log[0] === 'Striker is Confused. Coin flip: heads, the attack goes ahead.'
      outcomes.add(heads)
      if (heads) {
        expect(after.players[1].active?.damage).toBe(30)
        expect(after.players[0].active?.damage).toBe(0)
      } else {
        expect(log[0]).toBe('Striker is Confused and tried to use Ember. Coin flip: tails, the attack failed and Striker took 30 damage (30 total).')
        expect(after.players[1].active?.damage).toBe(0)
        expect(after.players[0].active?.damage).toBe(30)
      }
      expect(after.turn).toBe(state.turn + 1)
    }
    expect(outcomes).toEqual(new Set([true, false]))
  })

  it('off: no coin is flipped and the attack goes ahead', () => {
    const state = confused(3, { ...ALL_ON, confusion: false })
    const after = run(state, { type: 'ATTACK', index: 0, damage: 30 })
    expect(after.players[1].active?.damage).toBe(30)
    expect(since(state, after)[0]).toBe('Striker used Ember: 30 damage to Soaker (30 total).')
  })
})

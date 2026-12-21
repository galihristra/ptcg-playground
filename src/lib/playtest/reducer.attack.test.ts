// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { actionsFor, canOpenAttacks } from '../../features/playtest/cardActions'
import { basicEnergy, entry, pokemon, trainer } from '../testUtils'
import type { DeckEntry } from '../validation'
import { attackNotes, energyStatus, finalDamage, parseDamage, typeMatchup } from './attacks'
import { assertConservation } from './invariants'
import { reduce } from './reducer'
import { createGame, createVersusGame } from './setup'
import { currentPlayer, topCard } from './selectors'
import type { Action, CardInstance, GameState } from './types'

const STRIKER = pokemon('Striker', {
  hp: 70,
  types: ['Fire'],
  attacks: [
    { name: 'Ember', cost: ['Fire'], damage: 30 },
    { name: 'Blaze', cost: ['Fire', 'Colorless'], damage: '60+', effect: 'Flip a coin. If heads, this attack does 30 more damage.' },
  ],
  weaknesses: [{ type: 'Water', value: '×2' }],
})
const SOAKER = pokemon('Soaker', { hp: 60, types: ['Water'], attacks: [{ name: 'Splash', cost: ['Water'], damage: 20 }], weaknesses: [{ type: 'Fire', value: '×2' }] })
const DECK: DeckEntry[] = [entry(STRIKER, 4), entry(SOAKER, 4), entry(trainer('Ball'), 4), entry(basicEnergy('Fire Energy'), 24), entry(basicEnergy('Water Energy', { id: 'sve-003', localId: '003' }), 24)]

const run = (state: GameState, ...actions: Action[]) => {
  const next = actions.reduce(reduce, state)
  assertConservation(next)
  return next
}
const lastLog = (state: GameState) => state.log[state.log.length - 1].text
const logTexts = (state: GameState) => state.log.map((e) => e.text)

function cardOf(state: GameState, player: number, name: string): string {
  const p = state.players[player]
  const card = [...p.hand, ...p.deck].find((c) => c.card.name === name)
  if (!card) throw new Error(`No ${name} for player ${player}`)
  return card.uid
}

/** Versus: player 0 has a Striker Active, player 1 a Soaker Active and a Soaker on the Bench. Player 0 goes first; it is turn 3 (player 0's second turn). */
function versus(): GameState {
  let state = createVersusGame([{ name: 'Alpha', entries: DECK }, { name: 'Beta', entries: DECK }], 5)
  state = run(state, { type: 'MOVE', uid: cardOf(state, 0, 'Striker'), to: 'active' }, { type: 'MOVE', uid: cardOf(state, 1, 'Soaker'), to: 'active' })
  state = run(state, { type: 'MOVE', uid: cardOf(state, 1, 'Soaker'), to: 'bench' })
  return run(state, { type: 'START_GAME', goingFirst: true }, { type: 'END_TURN' }, { type: 'END_TURN' })
}

describe('ATTACK', () => {
  it('puts the damage on the opponent’s Active Pokémon, logs it and ends the turn', () => {
    const state = versus()
    expect(currentPlayer(state)).toBe(0)
    const after = run(state, { type: 'ATTACK', index: 0, damage: 30 })
    expect(after.players[1].active?.damage).toBe(30)
    expect(after.turn).toBe(state.turn + 1)
    expect(currentPlayer(after)).toBe(1)
    expect(logTexts(after).slice(-2)).toEqual(['Striker used Ember: 30 damage to Soaker (30 total).', 'Turn 4.'])
  })

  it('Knocks Out the defender when the damage reaches its HP, and the attacker is owed the Prize card', () => {
    const after = run(versus(), { type: 'ATTACK', index: 1, damage: 60 })
    expect(after.players[1].active).toBeNull()
    expect(after.players[1].discard.map((c) => c.card.name)).toContain('Soaker')
    expect(after.players[0].pendingPrizes).toBe(1)
    expect(logTexts(after).slice(-2)).toEqual(['Soaker was Knocked Out (1 card discarded).', 'Turn 4.'])
  })

  it('with no damage, only logs the attack and ends the turn', () => {
    const state = versus()
    const after = run(state, { type: 'ATTACK', index: 1 })
    expect(after.players[1].active?.damage).toBe(0)
    expect(logTexts(after).slice(-2)).toEqual(['Striker used Blaze.', 'Turn 4.'])
  })

  it('in solo, logs the damage without placing it', () => {
    let state = createGame(DECK, 5)
    state = run(state, { type: 'MOVE', uid: cardOf(state, 0, 'Striker'), to: 'active' }, { type: 'START_GAME', goingFirst: false })
    const after = run(state, { type: 'ATTACK', index: 0, damage: 30 })
    expect(logTexts(after).slice(-2)).toEqual(['Striker used Ember for 30 damage.', 'Turn 2.'])
  })

  it('is a no-op (same reference) when it can’t be resolved', () => {
    const state = versus()
    expect(reduce(state, { type: 'ATTACK', index: 2 })).toBe(state)
    expect(reduce(state, { type: 'ATTACK', index: 0, damage: 25 })).toBe(state)
    expect(reduce(state, { type: 'ATTACK', index: 0, damage: -10 })).toBe(state)
    const noActive = { ...state, players: [{ ...state.players[0], active: null }, state.players[1]] }
    expect(reduce(noActive, { type: 'ATTACK', index: 0 })).toBe(noActive)
    const setup = createVersusGame([{ name: 'Alpha', entries: DECK }, { name: 'Beta', entries: DECK }], 5)
    expect(reduce(setup, { type: 'ATTACK', index: 0 })).toBe(setup)
  })
})

describe('attack dialog access', () => {
  it('offers Attack… only on the Active Pokémon of the player whose turn it is', () => {
    const state = versus()
    const mine = topCard(state.players[0].active!).uid
    const theirs = topCard(state.players[1].active!).uid
    expect(canOpenAttacks(state, mine)).toBe(true)
    expect(canOpenAttacks(state, theirs)).toBe(false)
    expect(actionsFor(state, mine, 0)[0]).toEqual({ label: 'Attack…', tone: 'primary', open: 'ATTACK' })
    expect(actionsFor(state, theirs, 0).map((a) => a.label)).not.toContain('Attack…')
    const bench = topCard(state.players[1].bench[0]).uid
    expect(canOpenAttacks(state, bench)).toBe(false)
  })
})

describe('attack helpers', () => {
  it('reads printed damage', () => {
    expect(parseDamage(60)).toEqual({ base: 60, modifier: null })
    expect(parseDamage('60')).toEqual({ base: 60, modifier: null })
    expect(parseDamage('30+')).toEqual({ base: 30, modifier: '+' })
    expect(parseDamage('20×')).toEqual({ base: 20, modifier: '×' })
    expect(parseDamage('20x')).toEqual({ base: 20, modifier: '×' })
    expect(parseDamage('100-')).toEqual({ base: 100, modifier: '-' })
    expect(parseDamage(undefined)).toEqual({ base: 0, modifier: null })
  })

  const energy = (...names: string[]): CardInstance[] =>
    names.map((name, i) => ({ uid: `e#${i}`, card: name === 'Special' ? basicEnergy('Jet Energy', { energyType: 'Special' }) : basicEnergy(`${name} Energy`) }))

  it('checks the attached Energy against the cost', () => {
    expect(energyStatus(['Fire', 'Colorless'], energy('Fire', 'Water'))).toBe('ok')
    expect(energyStatus(['Fire', 'Colorless'], energy('Water', 'Water'))).toBe('short')
    expect(energyStatus(['Fire', 'Colorless'], energy('Fire'))).toBe('short')
    expect(energyStatus(['Colorless', 'Colorless'], energy('Fire', 'Special'))).toBe('unknown')
    expect(energyStatus(['Fire'], energy('Fire', 'Special'))).toBe('ok')
    expect(energyStatus(undefined, [])).toBe('ok')
    expect(energyStatus([], [])).toBe('ok')
  })

  it('applies Weakness, then Resistance', () => {
    expect(typeMatchup(STRIKER, SOAKER)).toEqual({ weakness: true, resistance: 0 })
    expect(typeMatchup(STRIKER, pokemon('Plain'))).toEqual({ weakness: false, resistance: 0 })
    expect(typeMatchup(SOAKER, STRIKER)).toEqual({ weakness: true, resistance: 0 })
    expect(typeMatchup(SOAKER, pokemon('Wall', { resistances: [{ type: 'Water', value: '-30' }] }))).toEqual({ weakness: false, resistance: 30 })
    expect(finalDamage(60, true, 0)).toBe(120)
    expect(finalDamage(60, true, 30)).toBe(90)
    expect(finalDamage(20, false, 30)).toBe(0)
  })

  it('notes the first-turn rule and conditions that stop an attack', () => {
    let first = createVersusGame([{ name: 'Alpha', entries: DECK }, { name: 'Beta', entries: DECK }], 5)
    first = run(first, { type: 'MOVE', uid: cardOf(first, 0, 'Striker'), to: 'active' }, { type: 'MOVE', uid: cardOf(first, 1, 'Soaker'), to: 'active' }, { type: 'START_GAME', goingFirst: true })
    expect(attackNotes(first)).toEqual(['The player going first can’t attack on their first turn.'])
    // The player going second may attack on their first turn.
    expect(attackNotes(run(first, { type: 'END_TURN' }))).toEqual([])

    const asleep = run(versus(), { type: 'SET_CONDITION', target: 'p1', condition: 'asleep' })
    expect(attackNotes(asleep)).toEqual(['Striker is Asleep and can’t attack.'])
    expect(lastLog(run(asleep, { type: 'ATTACK', index: 0 }))).toBe('Turn 4.')
  })
})

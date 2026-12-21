// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { basicEnergy, entry, pokemon, stage1, supporter, tool, trainer } from '../../testUtils'
import type { DeckEntry } from '../../validation'
import { assertConservation } from '../invariants'
import { reduce } from '../reducer'
import { createGame, createVersusGame } from '../setup'
import type { Action, GameState } from '../types'
import { effectFromText } from './patterns'
import { choose, effectFor, isDone, startEffect, toAction, type EffectRun } from './run'

const SMALL = pokemon('Smallfry', { hp: 60 })
const BIG = pokemon('Bigshot', { hp: 120 })
const EVO = stage1('Grower', 'Smallfry')
const RESEARCH = supporter("Professor's Research")
const IONO = supporter('Iono')
const JUDGE = supporter('Judge')
const BOSS = supporter('Boss’s Orders')
const NEST = trainer('Nest Ball')
const POFFIN = trainer('Buddy-Buddy Poffin')
const ULTRA = trainer('Ultra Ball')
const RETRIEVAL = trainer('Energy Retrieval')
const SWITCH = trainer('Switch')
const POTION = trainer('Potion')
const CAPE = tool('Cape')
const DRAWER = trainer('Card Drawer', { effect: 'Draw 3 cards.' })
const ODD = trainer('Odd Card', { effect: "Draw 3 cards. You can't use this card during your first turn." })
const FIRE = basicEnergy('Fire Energy')

const DECK: DeckEntry[] = [
  entry(SMALL, 4),
  entry(BIG, 4),
  entry(EVO, 2),
  entry(RESEARCH, 2),
  entry(IONO, 2),
  entry(JUDGE, 1),
  entry(BOSS, 2),
  entry(NEST, 2),
  entry(POFFIN, 2),
  entry(ULTRA, 2),
  entry(RETRIEVAL, 2),
  entry(SWITCH, 2),
  entry(POTION, 2),
  entry(CAPE, 1),
  entry(DRAWER, 2),
  entry(ODD, 1),
  entry(FIRE, 25),
]

const run = (state: GameState, ...actions: Action[]) => {
  const next = actions.reduce(reduce, state)
  assertConservation(next)
  return next
}
const find = (state: GameState, player: number, name: string, zones: ('hand' | 'deck' | 'discard')[] = ['hand', 'deck']) => {
  const p = state.players[player]
  const card = zones.flatMap((z) => p[z]).find((c) => c.card.name === name)
  if (!card) throw new Error(`No ${name}`)
  return card.uid
}
const toHand = (state: GameState, player: number, name: string) => {
  const uid = find(state, player, name, ['deck', 'hand', 'discard'])
  return { state: run(state, { type: 'MOVE', uid, to: 'hand' }), uid }
}

/** Versus on turn 1, each player with a Smallfry Active. */
function versus(): GameState {
  let state = createVersusGame([{ name: 'A', entries: DECK }, { name: 'B', entries: DECK }], 11)
  state = run(state, { type: 'MOVE', uid: find(state, 0, 'Smallfry'), to: 'active' }, { type: 'MOVE', uid: find(state, 1, 'Smallfry'), to: 'active' })
  return run(state, { type: 'START_GAME', goingFirst: true })
}

/** Plays the card's effect, answering each request with `answers` in order, and applies it to the game as one BATCH. */
function play(state: GameState, uid: string, ...answers: ((r: EffectRun) => string[])[]): { state: GameState; run: EffectRun } {
  let r = startEffect(state, uid)
  if (!r) throw new Error('no effect')
  for (const answer of answers) r = choose(r, answer(r))
  expect(isDone(r)).toBe(true)
  const after = run(state, toAction(r))
  // The real game ends up where the working copy did, plus one log line per note.
  expect({ ...after, log: [] }).toEqual({ ...r.state, log: [] })
  expect(after.log.slice(r.state.log.length).map((e) => e.text)).toEqual(r.notes.map((n) => `${r.name}: ${n}`))
  return { state: after, run: r }
}
const cardOptions = (r: EffectRun) => (r.request?.kind === 'cards' ? r.request.options : [])
const pokemonOptions = (r: EffectRun) => (r.request?.kind === 'pokemon' ? r.request.options : [])

describe('effectFor', () => {
  it('uses the hand-written list by name, ignoring apostrophe style', () => {
    expect(effectFor(BOSS)).toMatchObject({ source: 'list', steps: [{ kind: 'gust' }] })
    expect(effectFor(RESEARCH)?.steps).toEqual([{ kind: 'discardHand' }, { kind: 'draw', count: 7 }])
  })

  it('falls back to the card text for other Trainers, and gives nothing for unknown text', () => {
    expect(effectFor(DRAWER)).toMatchObject({ source: 'text', steps: [{ kind: 'draw', count: 3 }] })
    expect(effectFor(ODD)).toBeNull()
    expect(effectFor(SMALL)).toBeNull()
  })
})

describe('effectFromText', () => {
  it.each([
    ['Draw 2 cards.', [{ kind: 'draw', count: 2 }]],
    ['Draw a card.', [{ kind: 'draw', count: 1 }]],
    ['Shuffle your hand into your deck. Then, draw 5 cards.', [{ kind: 'handToDeck', position: 'shuffle' }, { kind: 'draw', count: 5 }]],
    ['Discard your hand and draw 6 cards.', [{ kind: 'discardHand' }, { kind: 'draw', count: 6 }]],
    ['Heal 30 damage from your Active Pokémon.', [{ kind: 'heal', amount: 30, target: 'active' }]],
    ['Heal 60 damage from 1 of your Pokémon.', [{ kind: 'heal', amount: 60, target: 'choose' }]],
    ['Switch your Active Pokémon with 1 of your Benched Pokémon.', [{ kind: 'switchSelf' }]],
    ['Switch in 1 of your opponent’s Benched Pokémon to the Active Spot.', [{ kind: 'gust' }]],
  ])('%s', (text, steps) => {
    expect(effectFromText(text)?.steps).toEqual(steps)
  })

  it('reads Basic Pokémon and Energy searches', () => {
    expect(effectFromText('Search your deck for a Basic Pokémon and put it onto your Bench. Then, shuffle your deck.')?.steps).toEqual([
      { kind: 'search', from: 'deck', filter: { basicPokemon: true }, max: 1, to: 'bench', label: 'a Basic Pokémon' },
    ])
    expect(effectFromText('Search your deck for up to 2 Basic Energy cards, reveal them, and put them into your hand. Then, shuffle your deck.')?.steps).toEqual([
      { kind: 'search', from: 'deck', filter: { basicEnergy: true }, max: 2, to: 'hand', label: 'up to 2 Basic Energy' },
    ])
  })

  it('refuses text with any sentence it does not know', () => {
    expect(effectFromText('Flip a coin. If heads, draw 3 cards.')).toBeNull()
    expect(effectFromText('')).toBeNull()
  })
})

describe('startEffect', () => {
  it('only starts for a Trainer in the hand with a known effect, not Tools or Stadiums', () => {
    const state = versus()
    expect(startEffect(state, find(state, 0, 'Nest Ball', ['deck']))).toBeNull()
    const withCape = toHand(state, 0, 'Cape')
    expect(startEffect(withCape.state, withCape.uid)).toBeNull()
    const withOdd = toHand(state, 0, 'Odd Card')
    expect(startEffect(withOdd.state, withOdd.uid)).toBeNull()
  })

  it('does not touch the game until the BATCH is dispatched, and the BATCH is one undo step', () => {
    const { state, uid } = toHand(versus(), 0, 'Card Drawer')
    const r = startEffect(state, uid)!
    expect(isDone(r)).toBe(true)
    expect(state.players[0].hand.map((c) => c.uid)).toContain(uid)
    const after = run(state, toAction(r))
    expect(after.players[0].hand).toHaveLength(state.players[0].hand.length - 1 + 3)
    expect(after.players[0].discard.map((c) => c.uid)).toContain(uid)
  })
})

describe('hand-written effects', () => {
  it("Professor's Research discards the hand and draws 7", () => {
    const { state, uid } = toHand(versus(), 0, "Professor's Research")
    const before = state.players[0].hand.filter((c) => c.uid !== uid)
    const after = play(state, uid).state
    expect(after.players[0].hand).toHaveLength(7)
    expect(after.players[0].discard.map((c) => c.uid)).toEqual(expect.arrayContaining([uid, ...before.map((c) => c.uid)]))
  })

  it('Iono: each player puts their hand on the bottom and draws one card per remaining Prize card', () => {
    let { state, uid } = toHand(versus(), 0, 'Iono')
    state = run(state, { type: 'TAKE_PRIZE', uid: state.players[1].prizes[0].uid })
    state = run(state, { type: 'TAKE_PRIZE', uid: state.players[1].prizes[0].uid })
    const after = play(state, uid).state
    expect(after.players[0].hand).toHaveLength(6)
    expect(after.players[1].hand).toHaveLength(4)
  })

  it('Judge: each player shuffles their hand into their deck and draws 4', () => {
    const { state, uid } = toHand(versus(), 0, 'Judge')
    const after = play(state, uid).state
    expect(after.players.map((p) => p.hand.length)).toEqual([4, 4])
    expect(after.players[1].deck.length).toBe(state.players[1].deck.length + state.players[1].hand.length - 4)
  })

  it("Boss's Orders switches in the chosen opponent's Benched Pokémon", () => {
    let state = versus()
    state = run(state, { type: 'MOVE', uid: find(state, 1, 'Bigshot'), to: 'bench' }, { type: 'MOVE', uid: find(state, 1, 'Smallfry'), to: 'bench' })
    const withBoss = toHand(state, 0, 'Boss’s Orders')
    const after = play(withBoss.state, withBoss.uid, (r) => [pokemonOptions(r).find((o) => o.card.card.name === 'Bigshot')!.slotId]).state
    expect(after.players[1].active?.stack[0].card.name).toBe('Bigshot')
  })

  it('with only one choice, picks it without asking', () => {
    let state = versus()
    state = run(state, { type: 'MOVE', uid: find(state, 1, 'Bigshot'), to: 'bench' })
    const withBoss = toHand(state, 0, 'Boss’s Orders')
    expect(play(withBoss.state, withBoss.uid).state.players[1].active?.stack[0].card.name).toBe('Bigshot')
  })

  it('a step with nothing to do leaves a note, e.g. Switch with an empty Bench', () => {
    const { state, uid } = toHand(versus(), 0, 'Switch')
    const { run: r } = play(state, uid)
    expect(r.notes).toEqual(['You have no Benched Pokémon this card can switch in.'])
  })

  it('Nest Ball offers only Basic Pokémon from the deck, puts the pick on the Bench and shuffles', () => {
    const { state, uid } = toHand(versus(), 0, 'Nest Ball')
    const r = startEffect(state, uid)!
    expect(new Set(cardOptions(r).map((c) => c.card.name))).toEqual(new Set(['Smallfry', 'Bigshot']))
    expect(r.request).toMatchObject({ min: 0, max: 1 })
    const pick = cardOptions(r).find((c) => c.card.name === 'Bigshot')!.uid
    const done = choose(r, [pick])
    expect(done.actions.slice(-2)).toEqual([{ type: 'MOVE', uid: pick, to: 'bench' }, { type: 'SHUFFLE_DECK', player: 0 }])
    expect(run(state, toAction(done)).players[0].bench.map((s) => s.stack[0].card.name)).toEqual(['Bigshot'])
  })

  it('Buddy-Buddy Poffin takes up to 2 Basic Pokémon with 70 HP or less, limited by Bench room', () => {
    let { state, uid } = toHand(versus(), 0, 'Buddy-Buddy Poffin')
    const r = startEffect(state, uid)!
    expect(new Set(cardOptions(r).map((c) => c.card.name))).toEqual(new Set(['Smallfry']))
    expect(r.request).toMatchObject({ max: 2 })
    for (let i = 0; i < 4; i++) state = run(state, { type: 'MOVE', uid: find(state, 0, 'Fire Energy', ['deck']), to: 'bench' })
    expect(startEffect(state, uid)!.request).toMatchObject({ max: 1 })
  })

  it('a choice outside the options, or too many cards, is refused', () => {
    const { state, uid } = toHand(versus(), 0, 'Nest Ball')
    const r = startEffect(state, uid)!
    expect(choose(r, ['nope'])).toBe(r)
    expect(choose(r, cardOptions(r).slice(0, 2).map((c) => c.uid))).toBe(r)
  })

  it('Ultra Ball: the discard cost, then a Pokémon from the deck to the hand', () => {
    let { state, uid } = toHand(versus(), 0, 'Ultra Ball')
    const r = startEffect(state, uid)!
    expect(r.request).toMatchObject({ kind: 'cards', min: 2, max: 2 })
    expect(cardOptions(r).map((c) => c.uid)).not.toContain(uid)
    const cost = cardOptions(r).slice(0, 2).map((c) => c.uid)
    const afterCost = choose(r, cost)
    expect(cardOptions(afterCost).every((c) => c.card.category === 'Pokemon')).toBe(true)
    const target = cardOptions(afterCost)[0].uid
    state = run(state, toAction(choose(afterCost, [target])))
    expect(state.players[0].discard.map((c) => c.uid)).toEqual(expect.arrayContaining([uid, ...cost]))
    expect(state.players[0].hand.map((c) => c.uid)).toContain(target)
  })

  it('Energy Retrieval takes up to 2 Basic Energy from the discard pile without shuffling', () => {
    let { state, uid } = toHand(versus(), 0, 'Energy Retrieval')
    for (let i = 0; i < 3; i++) state = run(state, { type: 'MOVE', uid: find(state, 0, 'Fire Energy', ['deck']), to: 'discard' })
    const r = startEffect(state, uid)!
    expect(cardOptions(r)).toHaveLength(3)
    const done = choose(r, cardOptions(r).slice(0, 2).map((c) => c.uid))
    expect(done.actions.some((a) => a.type === 'SHUFFLE_DECK')).toBe(false)
  })

  it('Potion heals the chosen damaged Pokémon', () => {
    let { state, uid } = toHand(versus(), 0, 'Potion')
    const active = state.players[0].active!.id
    state = run(state, { type: 'ADD_DAMAGE', target: active, amount: 40 })
    expect(play(state, uid).state.players[0].active?.damage).toBe(10)
  })

  it('in solo, a gust does nothing and says why', () => {
    let state = createGame(DECK, 3)
    state = run(state, { type: 'MOVE', uid: find(state, 0, 'Smallfry'), to: 'active' }, { type: 'START_GAME', goingFirst: true })
    const withBoss = toHand(state, 0, 'Boss’s Orders')
    expect(play(withBoss.state, withBoss.uid).run.notes).toEqual(['There is no opponent in solo play.'])
  })
})

describe('BATCH', () => {
  it('applies actions in order and skips frame-changing ones', () => {
    const state = versus()
    const after = run(state, { type: 'BATCH', actions: [{ type: 'DRAW', count: 1, player: 0 }, { type: 'END_TURN' }, { type: 'DRAW', count: 1, player: 0 }] })
    expect(after.turn).toBe(state.turn)
    expect(after.players[0].hand).toHaveLength(state.players[0].hand.length + 2)
  })
})

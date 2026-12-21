// @vitest-environment node
// The Supporters from Galih's list, each played from a set-up position.
import { describe, expect, it } from 'vitest'
import { basicEnergy, entry, pokemon, stage1, stage2, supporter } from '../../testUtils'
import type { DeckEntry } from '../../validation'
import { applicableBonuses } from '../attacks'
import { assertConservation } from '../invariants'
import { reduce } from '../reducer'
import { createGame, createVersusGame } from '../setup'
import type { Action, GameState } from '../types'
import { choose, isDone, startEffect, toAction, type EffectRun } from './run'

const BASIC = pokemon('Mon', { hp: 60 })
const MID = stage1('Midmon', 'Mon')
const TOP = stage2('Topmon', 'Midmon')
const EX = pokemon('Big ex', { hp: 200, suffix: 'ex' })
const MEGA = pokemon('Mega Big ex', { hp: 300, suffix: 'ex' })
const DARK = pokemon('Shade', { hp: 70, types: ['Darkness'] })
const ROCKET = pokemon("Team Rocket's Rat", { hp: 60 })
const ROCKET2 = pokemon("Team Rocket's Bat", { hp: 60 })
const FIRE = basicEnergy('Fire Energy')
const WATER = basicEnergy('Water Energy', { id: 'sve-003', localId: '003' })
const DARK_E = basicEnergy('Darkness Energy', { id: 'sve-007', localId: '007' })
const NAMES = [
  'Cyrano',
  'Judge',
  'Crispin',
  "Ciphermaniac's Codebreaking",
  "Lillie's Determination",
  "Boss's Orders",
  'Dawn',
  "Wally's Compassion",
  'Hilda',
  "Janine's Secret Art",
  "Black Belt's Training",
  "Lana's Aid",
  'Firebreather',
  'Gwynn',
  "Gladion's Final Battle",
  'Kieran',
  "Xerosic's Machinations",
  "Team Rocket's Petrel",
  "Team Rocket's Giovanni",
  "Team Rocket's Proton",
  "Team Rocket's Ariana",
  "Team Rocket's Archer",
]
const DECK: DeckEntry[] = [
  entry(BASIC, 4),
  entry(MID, 2),
  entry(TOP, 2),
  entry(EX, 2),
  entry(MEGA, 1),
  entry(DARK, 2),
  entry(ROCKET, 2),
  entry(ROCKET2, 1),
  ...NAMES.map((n) => entry(supporter(n), 1)),
  entry(FIRE, 8),
  entry(WATER, 8),
  entry(DARK_E, 6),
]

const run = (state: GameState, ...actions: Action[]) => {
  const next = actions.reduce(reduce, state)
  assertConservation(next)
  return next
}
const all = (state: GameState, player: number) => {
  const p = state.players[player]
  return [...p.hand, ...p.deck, ...p.discard]
}
const uidOf = (state: GameState, player: number, name: string) => {
  const c = all(state, player).find((x) => x.card.name === name)
  if (!c) throw new Error(`No ${name}`)
  return c.uid
}
const move = (state: GameState, player: number, name: string, to: Action extends infer _ ? 'active' | 'bench' | 'hand' | 'discard' : never) =>
  run(state, { type: 'MOVE', uid: uidOf(state, player, name), to })

/** Versus on turn 1: player 0 has Mon Active, player 1 has Mon Active and Big ex on the Bench. Player 0 holds `card`. */
function setup(card: string, extra: (s: GameState) => GameState = (s) => s): { state: GameState; uid: string } {
  let state = createVersusGame([{ name: 'A', entries: DECK }, { name: 'B', entries: DECK }], 21)
  state = move(state, 0, 'Mon', 'active')
  state = move(state, 1, 'Mon', 'active')
  state = move(state, 1, 'Big ex', 'bench')
  // Taken before the Prize cards are set, so it is never among them.
  const uid = uidOf(state, 0, card)
  state = run(state, { type: 'MOVE', uid, to: 'deck', position: 'bottom' }, { type: 'START_GAME', goingFirst: true })
  state = extra(state)
  return { state: run(state, { type: 'MOVE', uid, to: 'hand' }), uid }
}
const options = (r: EffectRun) => {
  const q = r.request
  if (!q) return []
  return q.kind === 'cards' ? q.options.map((c) => ({ id: c.uid, name: c.card.name })) : q.kind === 'pokemon' ? q.options.map((o) => ({ id: o.slotId, name: o.card.card.name })) : q.options.map((label, i) => ({ id: String(i), name: label }))
}
const pick = (r: EffectRun, ...names: string[]) => {
  const opts = options(r)
  const ids: string[] = []
  for (const n of names) {
    const o = opts.find((x) => x.name === n && !ids.includes(x.id))
    if (!o) throw new Error(`No option ${n} in ${opts.map((x) => x.name).join(', ')}`)
    ids.push(o.id)
  }
  const next = choose(r, ids)
  expect(next).not.toBe(r)
  return next
}
const finish = (state: GameState, r: EffectRun) => {
  expect(isDone(r)).toBe(true)
  const after = run(state, toAction(r))
  // The real game ends up where the working copy did, plus one log line per note.
  expect({ ...after, log: [] }).toEqual({ ...r.state, log: [] })
  expect(after.log.slice(r.state.log.length).map((e) => e.text)).toEqual(r.notes.map((n) => `${r.name}: ${n}`))
  return after
}
const names = (cards: { card: { name: string } }[]) => cards.map((c) => c.card.name)

describe('Supporters', () => {
  it('Cyrano offers only Pokémon ex, up to 3', () => {
    const { state, uid } = setup('Cyrano')
    const r = startEffect(state, uid)!
    expect(new Set(options(r).map((o) => o.name))).toEqual(new Set(['Big ex', 'Mega Big ex']))
    expect(r.request).toMatchObject({ min: 0, max: 3 })
    const after = finish(state, pick(r, 'Big ex', 'Mega Big ex'))
    expect(names(after.players[0].hand)).toEqual(expect.arrayContaining(['Big ex', 'Mega Big ex']))
  })

  it('Crispin puts one Basic Energy into the hand and attaches one of another type', () => {
    let { state, uid } = setup('Crispin')
    state = move(state, 0, 'Shade', 'bench')
    let r = startEffect(state, uid)!
    r = pick(r, 'Fire Energy')
    expect(options(r).some((o) => o.name === 'Fire Energy')).toBe(false)
    r = pick(r, 'Water Energy')
    expect(r.request).toMatchObject({ kind: 'pokemon' })
    r = pick(r, 'Shade')
    const after = finish(state, r)
    expect(names(after.players[0].hand)).toContain('Fire Energy')
    expect(names(after.players[0].bench[0].attached)).toEqual(['Water Energy'])
  })

  it("Ciphermaniac's Codebreaking puts the 2 picks on top of the deck in the order picked", () => {
    const { state, uid } = setup("Ciphermaniac's Codebreaking")
    let r = startEffect(state, uid)!
    expect(r.request).toMatchObject({ min: 2, max: 2, ordered: true })
    r = pick(r, 'Topmon', 'Cyrano')
    const after = finish(state, r)
    expect(names(after.players[0].deck.slice(0, 2))).toEqual(['Topmon', 'Cyrano'])
  })

  it("Lillie's Determination draws 8 with 6 Prize cards left, else 6", () => {
    const { state, uid } = setup("Lillie's Determination")
    expect(finish(state, startEffect(state, uid)!).players[0].hand).toHaveLength(8)
    const taken = run(state, { type: 'TAKE_PRIZE', uid: state.players[0].prizes[0].uid })
    expect(finish(taken, startEffect(taken, uid)!).players[0].hand).toHaveLength(6)
  })

  it('Dawn finds a Basic, a Stage 1 and a Stage 2 Pokémon', () => {
    const { state, uid } = setup('Dawn')
    let r = startEffect(state, uid)!
    r = pick(r, 'Shade')
    expect(options(r).map((o) => o.name)).toEqual(['Midmon', 'Midmon'])
    r = pick(r, 'Midmon')
    r = pick(r, 'Topmon')
    expect(names(finish(state, r).players[0].hand)).toEqual(expect.arrayContaining(['Shade', 'Midmon', 'Topmon']))
  })

  it("Wally's Compassion heals a Mega Evolution Pokémon ex fully and returns its Energy to the hand", () => {
    let { state, uid } = setup("Wally's Compassion", (s) => move(s, 0, 'Mega Big ex', 'bench'))
    const mega = state.players[0].bench[0].id
    state = run(state, { type: 'ADD_DAMAGE', target: mega, amount: 120 }, { type: 'ATTACH', uid: uidOf(state, 0, 'Fire Energy'), target: mega })
    state = run(state, { type: 'ADD_DAMAGE', target: state.players[0].active!.id, amount: 20 })
    const after = finish(state, startEffect(state, uid)!)
    expect(after.players[0].bench[0]).toMatchObject({ damage: 0, attached: [] })
    expect(names(after.players[0].hand)).toContain('Fire Energy')
    expect(after.players[0].active?.damage).toBe(20)
  })

  it('Hilda finds an Evolution Pokémon and an Energy card', () => {
    const { state, uid } = setup('Hilda')
    let r = startEffect(state, uid)!
    expect(new Set(options(r).map((o) => o.name))).toEqual(new Set(['Midmon', 'Topmon']))
    r = pick(r, 'Topmon')
    r = pick(r, 'Water Energy')
    expect(names(finish(state, r).players[0].hand)).toEqual(expect.arrayContaining(['Topmon', 'Water Energy']))
  })

  it("Janine's Secret Art attaches Darkness Energy to up to 2 Darkness Pokémon and Poisons the Active one", () => {
    let { state, uid } = setup("Janine's Secret Art")
    state = run(state, { type: 'KNOCK_OUT', target: state.players[0].active!.id })
    state = move(state, 0, 'Shade', 'active')
    state = move(state, 0, 'Shade', 'bench')
    let r = startEffect(state, uid)!
    expect(r.request).toMatchObject({ kind: 'pokemon', min: 0, max: 2 })
    r = pick(r, 'Shade', 'Shade')
    const after = finish(state, r)
    expect(names(after.players[0].active!.attached)).toEqual(['Darkness Energy'])
    expect(names(after.players[0].bench[0].attached)).toEqual(['Darkness Energy'])
    expect(after.players[0].active!.poisoned).toBe(true)
  })

  it("Black Belt's Training adds 40 against an Active Pokémon ex, this turn only", () => {
    const { state, uid } = setup("Black Belt's Training")
    const after = finish(state, startEffect(state, uid)!)
    const bonuses = after.players[0].turnCounts.attackBonuses
    expect(bonuses).toEqual([{ amount: 40, against: 'ex', source: "Black Belt's Training" }])
    expect(applicableBonuses(bonuses, BASIC, EX)).toHaveLength(1)
    expect(applicableBonuses(bonuses, BASIC, BASIC)).toHaveLength(0)
    expect(run(after, { type: 'END_TURN' }).players[0].turnCounts.attackBonuses).toEqual([])
  })

  it("Lana's Aid takes up to 3 Pokémon without a Rule Box or Basic Energy from the discard pile", () => {
    const { state, uid } = setup("Lana's Aid", (s) => move(move(move(s, 0, 'Big ex', 'discard'), 0, 'Shade', 'discard'), 0, 'Fire Energy', 'discard'))
    const r = startEffect(state, uid)!
    expect(new Set(options(r).map((o) => o.name))).toEqual(new Set(['Shade', 'Fire Energy']))
    expect(r.request).toMatchObject({ max: 3 })
  })

  it('Firebreather offers only Basic Fire Energy, up to 7', () => {
    const { state, uid } = setup('Firebreather')
    const r = startEffect(state, uid)!
    expect(new Set(options(r).map((o) => o.name))).toEqual(new Set(['Fire Energy']))
    expect(r.request).toMatchObject({ max: 7 })
  })

  it('Gwynn discards up to 2 Pokémon without a Rule Box and draws 3 for each', () => {
    const { state, uid } = setup('Gwynn', (s) => move(move(move(s, 0, 'Shade', 'hand'), 0, 'Topmon', 'hand'), 0, 'Big ex', 'hand'))
    let r = startEffect(state, uid)!
    expect(options(r).map((o) => o.name)).not.toContain('Big ex')
    const handBefore = state.players[0].hand.length - 1
    r = pick(r, 'Shade', 'Topmon')
    expect(finish(state, r).players[0].hand).toHaveLength(handBefore - 2 + 6)
  })

  it("Gladion's Final Battle warns unless it is the last card in the hand, and adds 80 for attackers without a Rule Box", () => {
    const { state, uid } = setup("Gladion's Final Battle")
    const r = startEffect(state, uid)!
    expect(r.notes[0]).toMatch(/^Check: this card can only be used when it is the last card in your hand/)
    const after = finish(state, r)
    const bonuses = after.players[0].turnCounts.attackBonuses
    expect(applicableBonuses(bonuses, BASIC, BASIC)).toHaveLength(1)
    expect(applicableBonuses(bonuses, EX, BASIC)).toHaveLength(0)
    const alone = { ...state, players: state.players.map((p, i) => (i === 0 ? { ...p, hand: p.hand.filter((c) => c.uid === uid), deck: [...p.deck, ...p.hand.filter((c) => c.uid !== uid)] } : p)) }
    expect(startEffect(alone, uid)!.notes).toEqual([])
  })

  it('Kieran offers a switch or a damage bonus', () => {
    const { state, uid } = setup('Kieran', (s) => move(s, 0, 'Shade', 'bench'))
    const r = startEffect(state, uid)!
    expect(r.request?.kind).toBe('option')
    const switched = finish(state, choose(r, ['0']))
    expect(switched.players[0].active?.stack[0].card.name).toBe('Shade')
    const bonus = finish(state, choose(r, ['1']))
    expect(bonus.players[0].turnCounts.attackBonuses).toEqual([{ amount: 30, against: 'exOrV', source: 'Kieran' }])
  })

  it("Xerosic's Machinations has the opponent discard down to 3 cards", () => {
    const { state, uid } = setup("Xerosic's Machinations")
    const r = startEffect(state, uid)!
    const n = state.players[1].hand.length - 3
    expect(r.request).toMatchObject({ kind: 'cards', min: n, max: n })
    const opts = options(r).slice(0, n).map((o) => o.id)
    expect(finish(state, choose(r, opts)).players[1].hand).toHaveLength(3)
  })

  it("Team Rocket's Petrel finds a Trainer card", () => {
    const { state, uid } = setup("Team Rocket's Petrel")
    const r = startEffect(state, uid)!
    expect(options(r).every((o) => NAMES.includes(o.name))).toBe(true)
  })

  it("Team Rocket's Giovanni switches only Team Rocket's Pokémon, and gusts only if it did", () => {
    const plain = setup("Team Rocket's Giovanni", (s) => move(s, 0, "Team Rocket's Rat", 'bench'))
    const r = startEffect(plain.state, plain.uid)!
    expect(r.notes).toEqual(["Your Active Pokémon can't be switched by this card.", "Your opponent's Pokémon weren't switched, since the first switch didn't happen."])

    let { state, uid } = setup("Team Rocket's Giovanni", (s) => move(s, 0, "Team Rocket's Rat", 'bench'))
    state = run(state, { type: 'KNOCK_OUT', target: state.players[0].active!.id })
    state = run(state, { type: 'PROMOTE', benchTarget: state.players[0].bench[0].id })
    state = move(state, 0, "Team Rocket's Bat", 'bench')
    const after = finish(state, startEffect(state, uid)!)
    expect(after.players[0].active?.stack[0].card.name).toBe("Team Rocket's Bat")
    expect(after.players[1].active?.stack[0].card.name).toBe('Big ex')
  })

  it("Team Rocket's Proton finds Basic Team Rocket's Pokémon", () => {
    const { state, uid } = setup("Team Rocket's Proton")
    const r = startEffect(state, uid)!
    expect(new Set(options(r).map((o) => o.name))).toEqual(new Set(["Team Rocket's Rat", "Team Rocket's Bat"]))
  })

  it("Team Rocket's Ariana draws up to 5, or 8 when all Pokémon in play are Team Rocket's", () => {
    const discard = (s: GameState) => run(s, { type: 'DISCARD_HAND', player: 0 })
    const five = setup("Team Rocket's Ariana", discard)
    expect(finish(five.state, startEffect(five.state, five.uid)!).players[0].hand).toHaveLength(5)
    let { state, uid } = setup("Team Rocket's Ariana", discard)
    state = run(state, { type: 'KNOCK_OUT', target: state.players[0].active!.id })
    state = move(state, 0, "Team Rocket's Rat", 'active')
    expect(finish(state, startEffect(state, uid)!).players[0].hand).toHaveLength(8)
  })

  it("Team Rocket's Archer: both hands into the decks, then 5 cards for you and 3 for the opponent, with a reminder of its condition", () => {
    const { state, uid } = setup("Team Rocket's Archer")
    const r = startEffect(state, uid)!
    expect(r.notes[0]).toMatch(/^Check: only usable if any of your Team Rocket's Pokémon were Knocked Out/)
    const after = finish(state, r)
    expect(after.players.map((p) => p.hand.length)).toEqual([5, 3])
  })

  it('in solo, effects on the opponent do nothing and say why', () => {
    let state = createGame(DECK, 4)
    state = move(state, 0, 'Mon', 'active')
    state = run(state, { type: 'START_GAME', goingFirst: true })
    state = move(state, 0, "Xerosic's Machinations", 'hand')
    expect(startEffect(state, uidOf(state, 0, "Xerosic's Machinations"))!.notes).toEqual(['There is no opponent in solo play.'])
  })
})

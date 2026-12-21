// Resolves a card effect step by step against a working copy of the game. Each step becomes ordinary
// reducer actions; a step that needs a choice waits for `choose`. Nothing touches the real game until
// the caller dispatches `toAction(run)`, a single BATCH, so cancelling is free and undo takes the
// whole effect back at once. Pure: the same game and choices always give the same actions.

import { normalizeName } from '../../legality'
import { hasRuleBox, isBasicEnergy, isBasicPokemon, isMegaEx, isPokemonEx, type Card } from '../../types'
import { basicEnergyType } from '../attacks'
import { reduce } from '../reducer'
import { allPokemonInPlay, locate, opponentOf, topCard } from '../selectors'
import type { Action, CardInstance, GameState, PokemonInPlay } from '../types'
import { BENCH_SIZE } from '../warnings'
import { effectFromText } from './patterns'
import { EFFECT_LIST } from './registry'
import type { CardEffect, CardFilter, Check, EffectStep, Who } from './types'

export type PokemonOption = { slotId: string; owner: number; card: CardInstance; damage: number; active: boolean; attached: number }

export type EffectRequest =
  /** `ordered`: the order of the picks matters (the first goes on top of the deck). */
  | { kind: 'cards'; prompt: string; options: CardInstance[]; min: number; max: number; ordered?: boolean }
  | { kind: 'pokemon'; prompt: string; options: PokemonOption[]; min: number; max: number }
  /** Pick one option by its index, as a string. */
  | { kind: 'option'; prompt: string; options: string[] }

export type EffectRun = {
  uid: string
  /** The card's name, for log lines such as an attack bonus. */
  name: string
  owner: number
  effect: CardEffect
  /** The steps left to the effect, with chosen options expanded in place. */
  steps: EffectStep[]
  /** Index of the step being resolved; equal to `steps.length` when done. */
  step: number
  /** Every action so far, starting with playing the card. */
  actions: Action[]
  /** The game after `actions`. */
  state: GameState
  /** The choice the current step waits for, or null when done. */
  request: EffectRequest | null
  /** Steps that couldn't do anything, and conditions to check. */
  notes: string[]
  /** Every card picked so far in this effect. */
  picked: CardInstance[]
  /** Cards picked by a search with `to: 'held'`, waiting for `attachHeld`. */
  held: string[]
  /** Whether the last step did anything, for "If you do". */
  lastDid: boolean
}

/** The effect for a card: the hand-written one if there is one, else one read from a Trainer's text. */
export function effectFor(card: Card): CardEffect | null {
  const listed = EFFECT_LIST[normalizeName(card.name)]
  if (listed) return { ...listed, source: 'list' }
  return card.category === 'Trainer' ? effectFromText(card.effect) : null
}

export function matches(card: Card, filter: CardFilter): boolean {
  if (filter.anyOf && !filter.anyOf.some((f) => matches(card, f))) return false
  const pokemon = card.category === 'Pokemon'
  if (filter.category && card.category !== filter.category) return false
  if (filter.trainerType && card.trainerType !== filter.trainerType) return false
  if (filter.basicPokemon && !isBasicPokemon(card)) return false
  if (filter.evolution && !(pokemon && (card.stage === 'Stage1' || card.stage === 'Stage2'))) return false
  if (filter.stage && !(pokemon && card.stage === filter.stage)) return false
  if (filter.pokemonType && !(pokemon && card.types?.includes(filter.pokemonType))) return false
  if (filter.pokemonEx && !isPokemonEx(card)) return false
  if (filter.megaEx && !isMegaEx(card)) return false
  if (filter.noRuleBox && !(pokemon && !hasRuleBox(card))) return false
  if (filter.basicEnergy && !isBasicEnergy(card)) return false
  if (filter.energyType && basicEnergyType(card) !== filter.energyType) return false
  if (filter.maxHp !== undefined && (card.hp === undefined || card.hp > filter.maxHp)) return false
  if (filter.namePrefix && !card.name.startsWith(filter.namePrefix)) return false
  return true
}

const playersFor = (state: GameState, owner: number, who: Who = 'self'): number[] => {
  if (who === 'self') return [owner]
  if (state.mode !== 'versus') return who === 'each' ? [owner] : []
  return who === 'opponent' ? [opponentOf(owner)] : [owner, opponentOf(owner)]
}

const pokemonOption =
  (state: GameState, owner: number) =>
  (slot: PokemonInPlay): PokemonOption => ({
    slotId: slot.id,
    owner,
    card: topCard(slot),
    damage: slot.damage,
    active: state.players[owner].active?.id === slot.id,
    attached: slot.attached.length,
  })
const ownPokemon = (state: GameState, owner: number, filter?: CardFilter) => allPokemonInPlay(state, owner).filter((s) => !filter || matches(topCard(s).card, filter))
const cardsText = (n: number) => (n === 1 ? '1 card' : `${n} cards`)
const NO_OPPONENT = 'There is no opponent in solo play.'

/** A condition's warning when it isn't met (or always, for a reminder), else null. */
function checkNote(state: GameState, owner: number, check: Check): string | null {
  switch (check.kind) {
    case 'opponentPrizesAtMost': {
      if (state.mode !== 'versus') return null
      const left = state.players[opponentOf(owner)].prizes.length
      return left > check.count ? `Check: this card can only be used when your opponent has ${check.count} or fewer Prize cards left (they have ${left}).` : null
    }
    case 'lastCardInHand': {
      // The card is already played in the working copy, so the hand must be empty now.
      const others = state.players[owner].hand.length
      return others > 0 ? `Check: this card can only be used when it is the last card in your hand (${cardsText(others)} left).` : null
    }
    case 'reminder':
      return `Check: ${check.text}`
  }
}

/** The opponent's hand or the owner's, for a discard step. */
const discarder = (state: GameState, owner: number, who: 'self' | 'opponent' = 'self') => (who === 'self' ? owner : state.mode === 'versus' ? opponentOf(owner) : null)

/** What the step needs the player to choose, or null when it resolves by itself. A string is a note: the step can't do anything. */
function requestFor(run: EffectRun, step: EffectStep): EffectRequest | string | null {
  const { state, owner } = run
  const p = state.players[owner]
  switch (step.kind) {
    case 'discardFromHand': {
      const player = discarder(state, owner, step.who)
      if (player === null) return NO_OPPONENT
      const options = state.players[player].hand.filter((c) => !step.filter || matches(c.card, step.filter))
      const whose = step.who === 'opponent' ? "your opponent's hand" : 'your hand'
      if (step.downTo !== undefined) {
        const n = Math.max(0, state.players[player].hand.length - step.downTo)
        if (n === 0) return `${step.who === 'opponent' ? 'Your opponent has' : 'You have'} ${step.downTo} or fewer cards in hand already.`
        return { kind: 'cards', prompt: `Choose ${cardsText(n)} to discard from ${whose}, leaving ${step.downTo}.`, options, min: n, max: n }
      }
      const count = step.count ?? 1
      if (step.upTo) {
        const max = Math.min(count, options.length)
        return { kind: 'cards', prompt: `Choose up to ${cardsText(count)} to discard from ${whose}.`, options, min: 0, max }
      }
      const n = Math.min(count, options.length)
      return { kind: 'cards', prompt: `Choose ${cardsText(n)} to discard from ${whose}.`, options, min: n, max: n }
    }
    case 'search': {
      const taken = new Set(run.picked.map((c) => normalizeName(c.card.name)))
      const options = p[step.from].filter((c) => matches(c.card, step.filter) && !(step.differentNames && taken.has(normalizeName(c.card.name))))
      const room = step.to === 'bench' ? Math.max(0, BENCH_SIZE - p.bench.length) : step.max
      const max = Math.min(step.max, room)
      if (max === 0 && step.to === 'bench') return 'The Bench is full.'
      const min = Math.min(step.min ?? 0, options.length, max)
      const where = step.from === 'deck' ? 'your deck' : 'your discard pile'
      const purpose = step.to === 'bench' ? ' to put onto your Bench' : step.to === 'top' ? '. The first card you pick goes on top of your deck' : step.to === 'held' ? ' to attach' : ''
      return { kind: 'cards', prompt: `Choose ${step.label} from ${where}${purpose}.`, options, min, max, ...(step.to === 'top' ? { ordered: true } : {}) }
    }
    case 'attachHeld': {
      if (run.held.length === 0) return null
      const options = allPokemonInPlay(state, owner).map(pokemonOption(state, owner))
      if (options.length === 0) return 'You have no Pokémon in play to attach to.'
      const names = run.held.map((uid) => locate(state, uid)?.card.card.name ?? 'the card').join(' and ')
      return { kind: 'pokemon', prompt: `Choose a Pokémon to attach ${names} to.`, options, min: 1, max: 1 }
    }
    case 'attachFromDeck': {
      const options = ownPokemon(state, owner, step.pokemon).map(pokemonOption(state, owner))
      if (options.length === 0) return `You have no ${step.label} in play.`
      if (!p.deck.some((c) => matches(c.card, step.card))) return 'No card in your deck fits.'
      return { kind: 'pokemon', prompt: `Choose up to ${step.max} ${step.label} to attach to.`, options, min: 0, max: Math.min(step.max, options.length) }
    }
    case 'heal': {
      if (step.target === 'active') return null
      const options = ownPokemon(state, owner, step.filter)
        .filter((s) => s.damage > 0)
        .map(pokemonOption(state, owner))
      if (options.length === 0) return 'None of the Pokémon this can heal has damage.'
      return { kind: 'pokemon', prompt: step.amount === 'all' ? 'Choose a Pokémon to heal all damage from.' : `Choose a Pokémon to heal ${step.amount} damage from.`, options, min: 1, max: 1 }
    }
    case 'switchSelf': {
      if (!p.active) return 'You have no Active Pokémon.'
      if (step.filter && !matches(topCard(p.active).card, step.filter)) return "Your Active Pokémon can't be switched by this card."
      const options = p.bench.filter((s) => !step.filter || matches(topCard(s).card, step.filter)).map(pokemonOption(state, owner))
      if (options.length === 0) return 'You have no Benched Pokémon this card can switch in.'
      return { kind: 'pokemon', prompt: 'Choose a Benched Pokémon to switch with your Active Pokémon.', options, min: 1, max: 1 }
    }
    case 'gust': {
      if (step.ifPrevious && !run.lastDid) return "Your opponent's Pokémon weren't switched, since the first switch didn't happen."
      if (state.mode !== 'versus') return NO_OPPONENT
      const them = opponentOf(owner)
      const o = state.players[them]
      if (!o.active || o.bench.length === 0) return 'Your opponent has no Benched Pokémon.'
      return { kind: 'pokemon', prompt: "Choose 1 of your opponent's Benched Pokémon to switch in.", options: o.bench.map(pokemonOption(state, them)), min: 1, max: 1 }
    }
    case 'choice':
      return { kind: 'option', prompt: 'Choose 1:', options: step.options.map((o) => o.label) }
    case 'check':
      return checkNote(state, owner, step.check)
    default:
      return null
  }
}

/** The actions for a step, given the uids or slot ids the player picked. */
function actionsForStep(run: EffectRun, step: EffectStep, picks: string[]): Action[] {
  const { state, owner } = run
  switch (step.kind) {
    case 'draw':
      return playersFor(state, owner, step.who).flatMap((player): Action[] => {
        const prizes = state.players[player].prizes.length
        const count = step.ifSixPrizes !== undefined && prizes === 6 ? step.ifSixPrizes : step.count === 'prizes' ? prizes : step.count
        return count > 0 ? [{ type: 'DRAW', count, player }] : []
      })
    case 'drawUntil': {
      const inPlay = allPokemonInPlay(state, owner)
      const bigger = step.bigger && inPlay.length > 0 && inPlay.every((s) => matches(topCard(s).card, step.bigger!.allInPlay))
      const count = (bigger ? step.bigger!.size : step.size) - state.players[owner].hand.length
      return count > 0 ? [{ type: 'DRAW', count, player: owner }] : []
    }
    case 'discardHand':
      return playersFor(state, owner, step.who).map((player) => ({ type: 'DISCARD_HAND', player }))
    case 'handToDeck':
      return playersFor(state, owner, step.who).map((player) => ({ type: 'HAND_TO_DECK', player, position: step.position }))
    case 'discardFromHand': {
      const discards: Action[] = picks.map((uid) => ({ type: 'MOVE', uid, to: 'discard' }))
      return step.drawPer && picks.length > 0 ? [...discards, { type: 'DRAW', count: picks.length * step.drawPer, player: owner }] : discards
    }
    case 'search': {
      const shuffle: Action[] = step.from === 'deck' && step.shuffle !== false ? [{ type: 'SHUFFLE_DECK', player: owner }] : []
      if (step.to === 'held') return shuffle
      // Shuffle first, then put the picks back on top so the first pick ends up on top.
      if (step.to === 'top') return [{ type: 'SHUFFLE_DECK', player: owner }, ...[...picks].reverse().map((uid): Action => ({ type: 'MOVE', uid, to: 'deck', position: 'top' }))]
      return [...picks.map((uid): Action => ({ type: 'MOVE', uid, to: step.to as 'hand' | 'bench' })), ...shuffle]
    }
    case 'attachHeld':
      return picks[0] ? run.held.map((uid) => ({ type: 'ATTACH', uid, target: picks[0] })) : []
    case 'attachFromDeck': {
      const cards = state.players[owner].deck.filter((c) => matches(c.card, step.card))
      const targets = picks.slice(0, cards.length)
      if (targets.length === 0) return []
      const out: Action[] = targets.map((target, i) => ({ type: 'ATTACH', uid: cards[i].uid, target }))
      out.push({ type: 'SHUFFLE_DECK', player: owner })
      const active = state.players[owner].active
      if (step.poisonActive && active && targets.includes(active.id) && !active.poisoned) out.push({ type: 'TOGGLE_POISON', target: active.id })
      return out
    }
    case 'heal': {
      const slot = step.target === 'active' ? state.players[owner].active : allPokemonInPlay(state, owner).find((s) => s.id === picks[0])
      if (!slot || slot.damage === 0) return []
      const amount = step.amount === 'all' ? slot.damage : step.amount
      const out: Action[] = [{ type: 'ADD_DAMAGE', target: slot.id, amount: -amount }]
      if (step.energyToHand) for (const c of slot.attached) if (c.card.category === 'Energy') out.push({ type: 'MOVE', uid: c.uid, to: 'hand' })
      return out
    }
    case 'switchSelf':
    case 'gust':
      return picks[0] ? [{ type: 'SWITCH', benchTarget: picks[0] }] : []
    case 'attackBonus':
      return [{ type: 'ADD_ATTACK_BONUS', player: owner, bonus: { ...step.bonus, source: run.name } }]
    case 'choice':
    case 'check':
      return []
  }
}

function apply(run: EffectRun, step: EffectStep, picks: string[]): EffectRun {
  const actions = actionsForStep(run, step, picks)
  const cards = step.kind === 'search' || step.kind === 'discardFromHand' ? picks.map((uid) => locate(run.state, uid)?.card).filter((c): c is CardInstance => !!c) : []
  return {
    ...run,
    actions: [...run.actions, ...actions],
    state: actions.reduce(reduce, run.state),
    step: run.step + 1,
    request: null,
    picked: [...run.picked, ...cards],
    held: step.kind === 'search' && step.to === 'held' ? picks : step.kind === 'attachHeld' ? [] : run.held,
    lastDid: actions.length > 0,
  }
}

const optionIds = (request: EffectRequest): string[] =>
  request.kind === 'cards' ? request.options.map((c) => c.uid) : request.kind === 'pokemon' ? request.options.map((o) => o.slotId) : request.options.map((_, i) => String(i))

/** Resolves steps until one needs a choice or the effect is done. A choice with nothing to choose from, or only one way to choose, is made automatically. */
function advance(run: EffectRun): EffectRun {
  let next = run
  while (next.step < next.steps.length) {
    const step = next.steps[next.step]
    const request = requestFor(next, step)
    if (typeof request === 'string') {
      const lastDid = step.kind === 'check' ? next.lastDid : false
      next = { ...next, step: next.step + 1, notes: [...next.notes, request], lastDid }
      continue
    }
    if (request === null) {
      next = step.kind === 'check' ? { ...next, step: next.step + 1 } : apply(next, step, [])
      continue
    }
    const forced = request.kind === 'cards' ? request.options.length <= request.min || request.max === 0 : request.kind === 'pokemon' && request.options.length === 1 && request.min >= 1
    if (forced) {
      next = apply(next, step, request.kind === 'cards' && request.max === 0 ? [] : optionIds(request))
      continue
    }
    return { ...next, request }
  }
  return { ...next, request: null }
}

/**
 * Starts the effect of a Trainer card in its owner's hand: the card is played first. Null when the
 * card has no known effect, isn't in the hand, or is a Stadium or Tool, whose effects last.
 */
export function startEffect(game: GameState, uid: string): EffectRun | null {
  const loc = locate(game, uid)
  if (!loc || loc.zone !== 'hand' || loc.where !== 'zone') return null
  const { card } = loc.card
  if (card.category !== 'Trainer' || card.trainerType === 'Stadium' || card.trainerType === 'Tool') return null
  const effect = effectFor(card)
  if (!effect) return null
  const play: Action = { type: 'PLAY_TRAINER', uid }
  return advance({
    uid,
    name: card.name,
    owner: loc.owner,
    effect,
    steps: effect.steps,
    step: 0,
    actions: [play],
    state: reduce(game, play),
    request: null,
    notes: [],
    picked: [],
    held: [],
    lastDid: false,
  })
}

/** Answers the current request. Picks that aren't options, or too few or too many, leave the run unchanged. */
export function choose(run: EffectRun, picks: string[]): EffectRun {
  const { request } = run
  if (!request) return run
  const ids = new Set(optionIds(request))
  const unique = [...new Set(picks)]
  if (unique.some((id) => !ids.has(id))) return run
  const step = run.steps[run.step]
  if (request.kind === 'option' || step.kind === 'choice') {
    if (unique.length !== 1 || step.kind !== 'choice') return run
    const chosen = step.options[Number(unique[0])]
    const steps = [...run.steps.slice(0, run.step), ...chosen.steps, ...run.steps.slice(run.step + 1)]
    return advance({ ...run, steps, request: null })
  }
  if (unique.length < request.min || unique.length > request.max) return run
  return advance(apply(run, step, unique))
}

export const isDone = (run: EffectRun) => run.request === null

/** The whole effect as one action for the real game. Notes (conditions to check, steps that did nothing) go to the log, tagged with the card's name. */
export const toAction = (run: EffectRun): Action => ({
  type: 'BATCH',
  actions: [...run.actions, ...run.notes.map((note): Action => ({ type: 'NOTE', text: `${run.name}: ${note}`, player: run.owner }))],
})

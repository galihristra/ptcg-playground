// Resolves a card effect step by step against a working copy of the game. Each step becomes ordinary
// reducer actions; a step that needs a choice waits for `choose`. Nothing touches the real game until
// the caller dispatches `toAction(run)`, a single BATCH, so cancelling is free and undo takes the
// whole effect back at once. Pure: the same game and choices always give the same actions.

import { normalizeName } from '../../legality'
import { isBasicEnergy, isBasicPokemon, type Card } from '../../types'
import { reduce } from '../reducer'
import { locate, opponentOf, topCard } from '../selectors'
import type { Action, CardInstance, GameState } from '../types'
import { BENCH_SIZE } from '../warnings'
import { effectFromText } from './patterns'
import { EFFECT_LIST } from './registry'
import type { CardEffect, CardFilter, EffectStep, Who } from './types'

export type PokemonOption = { slotId: string; owner: number; card: CardInstance; damage: number }

export type EffectRequest =
  | { kind: 'cards'; prompt: string; options: CardInstance[]; min: number; max: number }
  | { kind: 'pokemon'; prompt: string; options: PokemonOption[] }

export type EffectRun = {
  uid: string
  owner: number
  effect: CardEffect
  /** Index of the step being resolved; equal to the number of steps when done. */
  step: number
  /** Every action so far, starting with playing the card. */
  actions: Action[]
  /** The game after `actions`. */
  state: GameState
  /** The choice the current step waits for, or null when done. */
  request: EffectRequest | null
  /** Steps that couldn't do anything, e.g. no Benched Pokémon to switch with. */
  notes: string[]
}

/** The effect for a card: the hand-written one if there is one, else one read from a Trainer's text. */
export function effectFor(card: Card): CardEffect | null {
  const listed = EFFECT_LIST[normalizeName(card.name)]
  if (listed) return { ...listed, source: 'list' }
  return card.category === 'Trainer' ? effectFromText(card.effect) : null
}

export function matches(card: Card, filter: CardFilter): boolean {
  if (filter.anyOf && !filter.anyOf.some((f) => matches(card, f))) return false
  if (filter.category && card.category !== filter.category) return false
  if (filter.trainerType && card.trainerType !== filter.trainerType) return false
  if (filter.basicPokemon && !isBasicPokemon(card)) return false
  if (filter.basicEnergy && !isBasicEnergy(card)) return false
  if (filter.maxHp !== undefined && (card.hp === undefined || card.hp > filter.maxHp)) return false
  return true
}

const playersFor = (state: GameState, owner: number, who: Who = 'self'): number[] => {
  if (who === 'self') return [owner]
  if (state.mode !== 'versus') return who === 'each' ? [owner] : []
  return who === 'opponent' ? [opponentOf(owner)] : [owner, opponentOf(owner)]
}

const pokemonOption = (owner: number) => (slot: GameState['players'][number]['bench'][number]): PokemonOption => ({ slotId: slot.id, owner, card: topCard(slot), damage: slot.damage })

/** What the step needs the player to choose, or null when it resolves by itself. A string is a note: the step can't do anything. */
function requestFor(state: GameState, owner: number, step: EffectStep): EffectRequest | string | null {
  const p = state.players[owner]
  switch (step.kind) {
    case 'discardFromHand': {
      const options = p.hand.filter((c) => !step.filter || matches(c.card, step.filter))
      const n = Math.min(step.count, options.length)
      return { kind: 'cards', prompt: `Choose ${n === 1 ? '1 card' : `${n} cards`} to discard from your hand.`, options, min: n, max: n }
    }
    case 'search': {
      const options = p[step.from].filter((c) => matches(c.card, step.filter))
      const room = step.to === 'bench' ? Math.max(0, BENCH_SIZE - p.bench.length) : step.max
      const max = Math.min(step.max, room)
      if (max === 0 && step.to === 'bench') return 'The Bench is full.'
      const where = step.from === 'deck' ? 'your deck' : 'your discard pile'
      return { kind: 'cards', prompt: `Choose ${step.label} from ${where}${step.to === 'bench' ? ' to put onto your Bench' : ''}.`, options, min: 0, max }
    }
    case 'heal': {
      if (step.target === 'active') return null
      const options = [...(p.active ? [p.active] : []), ...p.bench].filter((s) => s.damage > 0).map(pokemonOption(owner))
      if (options.length === 0) return 'None of your Pokémon has damage to heal.'
      return { kind: 'pokemon', prompt: `Choose a Pokémon to heal ${step.amount} damage from.`, options }
    }
    case 'switchSelf': {
      if (!p.active || p.bench.length === 0) return 'You have no Benched Pokémon to switch with.'
      return { kind: 'pokemon', prompt: 'Choose a Benched Pokémon to switch with your Active Pokémon.', options: p.bench.map(pokemonOption(owner)) }
    }
    case 'gust': {
      if (state.mode !== 'versus') return 'There is no opponent in solo play.'
      const them = opponentOf(owner)
      const o = state.players[them]
      if (!o.active || o.bench.length === 0) return 'Your opponent has no Benched Pokémon.'
      return { kind: 'pokemon', prompt: "Choose 1 of your opponent's Benched Pokémon to switch in.", options: o.bench.map(pokemonOption(them)) }
    }
    default:
      return null
  }
}

/** The actions for a step, given the uids or slot ids the player picked. */
function actionsForStep(state: GameState, owner: number, step: EffectStep, picks: string[]): Action[] {
  switch (step.kind) {
    case 'draw':
      return playersFor(state, owner, step.who).flatMap((player): Action[] => {
        const count = step.count === 'prizes' ? state.players[player].prizes.length : step.count
        return count > 0 ? [{ type: 'DRAW', count, player }] : []
      })
    case 'discardHand':
      return playersFor(state, owner, step.who).map((player) => ({ type: 'DISCARD_HAND', player }))
    case 'handToDeck':
      return playersFor(state, owner, step.who).map((player) => ({ type: 'HAND_TO_DECK', player, position: step.position }))
    case 'discardFromHand':
      return picks.map((uid) => ({ type: 'MOVE', uid, to: 'discard' }))
    case 'search': {
      const moves: Action[] = picks.map((uid) => ({ type: 'MOVE', uid, to: step.to }))
      return step.from === 'deck' && step.shuffle !== false ? [...moves, { type: 'SHUFFLE_DECK', player: owner }] : moves
    }
    case 'heal': {
      const target = step.target === 'active' ? state.players[owner].active?.id : picks[0]
      return target ? [{ type: 'ADD_DAMAGE', target, amount: -step.amount }] : []
    }
    case 'switchSelf':
    case 'gust':
      return picks[0] ? [{ type: 'SWITCH', benchTarget: picks[0] }] : []
  }
}

function apply(run: EffectRun, actions: Action[]): EffectRun {
  return { ...run, actions: [...run.actions, ...actions], state: actions.reduce(reduce, run.state), step: run.step + 1, request: null }
}

/** Resolves steps until one needs a choice or the effect is done. A choice with nothing to choose from, or only one way to choose, is made automatically. */
function advance(run: EffectRun): EffectRun {
  let next = run
  while (next.step < next.effect.steps.length) {
    const step = next.effect.steps[next.step]
    const request = requestFor(next.state, next.owner, step)
    if (typeof request === 'string') {
      next = { ...apply(next, []), notes: [...next.notes, request] }
      continue
    }
    if (request === null) {
      next = apply(next, actionsForStep(next.state, next.owner, step, []))
      continue
    }
    const ids = request.kind === 'cards' ? request.options.map((c) => c.uid) : request.options.map((o) => o.slotId)
    const forced = request.kind === 'cards' ? request.options.length <= request.min : request.options.length === 1
    if (forced) {
      next = apply(next, actionsForStep(next.state, next.owner, step, ids))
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
  return advance({ uid, owner: loc.owner, effect, step: 0, actions: [play], state: reduce(game, play), request: null, notes: [] })
}

/** Answers the current request. Picks that aren't options, or too few or too many, leave the run unchanged. */
export function choose(run: EffectRun, picks: string[]): EffectRun {
  const { request } = run
  if (!request) return run
  const ids = new Set(request.kind === 'cards' ? request.options.map((c) => c.uid) : request.options.map((o) => o.slotId))
  const unique = [...new Set(picks)]
  if (unique.some((id) => !ids.has(id))) return run
  const [min, max] = request.kind === 'cards' ? [request.min, request.max] : [1, 1]
  if (unique.length < min || unique.length > max) return run
  return advance(apply(run, actionsForStep(run.state, run.owner, run.effect.steps[run.step], unique)))
}

export const isDone = (run: EffectRun) => run.request === null

/** The whole effect as one action for the real game. */
export const toAction = (run: EffectRun): Action => ({ type: 'BATCH', actions: run.actions })

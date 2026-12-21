// Handlers for the board: Pokémon in play, attachments, Trainers, and damage / condition markers.
// Same convention as zones.ts: an invalid action returns the same state reference.
// Nothing here enforces the rules of the game (that is what warnings are for); it only keeps the
// board consistent. Cards never cross sides: a card can only evolve or attach to its owner's Pokémon.

import { normalizeName } from '../../legality'
import { prizeValue } from '../../types'
import { allPokemonInPlay, findSlot, locate, opponentOf, stadiumInPlay, topCard } from '../selectors'
import type { Action, GameState, PokemonInPlay, SpecialCondition } from '../types'
import { appendLog, placeCard, plural, takeCard, updateSlot, withCounts, withPlayer } from './helpers'

type Of<T extends Action['type']> = Extract<Action, { type: T }>

const nameOf = (slot: PokemonInPlay) => topCard(slot).card.name
const withNotes = (text: string, notes: string[]) => (notes.length > 0 ? `${text} (${notes.join('; ')}).` : `${text}.`)
const clearConditions = (slot: PokemonInPlay): PokemonInPlay => ({ ...slot, condition: null, conditionSinceTurn: null, poisoned: false, burned: false })

/** Hand -> a new Benched Pokémon. */
export function playToBench(state: GameState, action: Of<'PLAY_TO_BENCH'>): GameState {
  const from = locate(state, action.uid)
  if (from?.zone !== 'hand') return state
  const taken = takeCard(state, action.uid)
  if (!taken) return state
  return appendLog(placeCard(taken.state, from.owner, taken.card, 'bench').state, `Played ${taken.card.card.name} to the Bench.`, from.owner)
}

/**
 * Puts a card on top of a Pokémon in play. The card may come from any zone (card effects evolve
 * from the deck or discard pile). Attachments and damage stay; Special Conditions are removed.
 * `evolveFrom` is not checked here: a mismatch is a warning, not an error.
 */
export function evolve(state: GameState, action: Of<'EVOLVE'>): GameState {
  const target = findSlot(state, action.target)
  const from = locate(state, action.uid)
  if (!target || !from || from.slotId === target.slot.id || from.owner !== target.owner) return state
  const taken = takeCard(state, action.uid)
  if (!taken) return state
  const next = updateSlot(taken.state, target.slot.id, (slot) => ({
    ...clearConditions(slot),
    stack: [...slot.stack, taken.card],
    evolvedOnTurn: state.turn,
    evolutionsOnTurn: slot.evolvedOnTurn === state.turn ? slot.evolutionsOnTurn + 1 : 1,
  }))
  return appendLog(next, withNotes(`Evolved ${nameOf(target.slot)} into ${taken.card.card.name}`, taken.notes), target.owner)
}

/** Attaches a card (Energy or Tool) from any zone to one of its owner's Pokémon. Only an Energy from the hand counts as the turn's attachment. */
export function attach(state: GameState, action: Of<'ATTACH'>): GameState {
  const target = findSlot(state, action.target)
  const from = locate(state, action.uid)
  if (!target || !from || from.slotId === target.slot.id || from.owner !== target.owner) return state
  const taken = takeCard(state, action.uid)
  if (!taken) return state
  let next = updateSlot(taken.state, target.slot.id, (slot) => ({ ...slot, attached: [...slot.attached, taken.card] }))
  if (from.zone === 'hand' && taken.card.card.category === 'Energy') {
    next = withCounts(next, from.owner, (t) => ({ ...t, energyAttached: t.energyAttached + 1 }))
  }
  return appendLog(next, withNotes(`Attached ${taken.card.card.name} to ${nameOf(target.slot)}`, taken.notes), from.owner)
}

/**
 * Plays a Trainer card from the hand. Supporters and Items go to the discard pile, a Stadium goes
 * to the Stadium spot (replacing the one in play, on either side). A Tool needs a target, so it is
 * left in the hand with a log line. A Trainer with an unknown type is discarded without counting anything.
 */
export function playTrainer(state: GameState, action: Of<'PLAY_TRAINER'>): GameState {
  const from = locate(state, action.uid)
  if (!from || from.zone !== 'hand' || from.card.card.category !== 'Trainer') return state
  const { owner } = from
  const { name, trainerType } = from.card.card
  if (trainerType === 'Tool') return appendLog(state, `${name} is a Pokémon Tool: attach it to a Pokémon instead.`, owner)

  const taken = takeCard(state, action.uid)
  if (!taken) return state
  if (trainerType === 'Stadium') {
    const old = stadiumInPlay(state)
    const sameName = old !== null && normalizeName(old.card.card.name) === normalizeName(name)
    const placed = placeCard(taken.state, owner, taken.card, 'stadium')
    const next = withCounts(placed.state, owner, (t) => ({ ...t, stadiumsPlayed: t.stadiumsPlayed + 1, sameNameStadiums: t.sameNameStadiums + (sameName ? 1 : 0) }))
    return appendLog(next, withNotes(`Played the Stadium ${name}`, placed.notes), owner)
  }
  const discarded = placeCard(taken.state, owner, taken.card, 'discard').state
  if (trainerType === 'Supporter') {
    return appendLog(withCounts(discarded, owner, (t) => ({ ...t, supportersPlayed: t.supportersPlayed + 1 })), `Played the Supporter ${name}.`, owner)
  }
  return appendLog(discarded, `Played ${name}.`, owner)
}

/** Swaps the Active Pokémon with one of the same player's Benched Pokémon, which takes over its Bench position. */
function swapActive(state: GameState, benchTarget: string): { state: GameState; owner: number; out: PokemonInPlay; into: PokemonInPlay } | null {
  const target = findSlot(state, benchTarget)
  if (!target) return null
  const { active, bench } = state.players[target.owner]
  if (!active || target.slot.id === active.id) return null
  const next = withPlayer(state, target.owner, { active: target.slot, bench: bench.map((slot) => (slot.id === target.slot.id ? clearConditions(active) : slot)) })
  return { state: next, owner: target.owner, out: active, into: target.slot }
}

/**
 * Retreats: the Active Pokémon swaps with a Benched one and loses its Special Conditions. Energy is
 * not discarded: the player pays the Retreat Cost by moving cards. Counts as the turn's retreat.
 */
export function retreat(state: GameState, action: Of<'RETREAT'>): GameState {
  const swapped = swapActive(state, action.benchTarget)
  if (!swapped) return state
  const next = withCounts(swapped.state, swapped.owner, (t) => ({ ...t, retreats: t.retreats + 1 }))
  return appendLog(next, `Retreated ${nameOf(swapped.out)} and sent out ${nameOf(swapped.into)}.`, swapped.owner)
}

/** The same swap as a retreat, caused by a card effect (Switch, Boss's Orders), so it is not counted. */
export function switchActive(state: GameState, action: Of<'SWITCH'>): GameState {
  const swapped = swapActive(state, action.benchTarget)
  if (!swapped) return state
  return appendLog(swapped.state, `Switched ${nameOf(swapped.out)} with ${nameOf(swapped.into)}.`, swapped.owner)
}

/** Moves a Benched Pokémon into its owner's empty Active Spot, e.g. after a Knock Out. */
export function promote(state: GameState, action: Of<'PROMOTE'>): GameState {
  const target = findSlot(state, action.benchTarget)
  if (!target) return state
  const { active, bench } = state.players[target.owner]
  if (active) return state
  const next = withPlayer(state, target.owner, { active: target.slot, bench: bench.filter((slot) => slot.id !== target.slot.id) })
  return appendLog(next, `Promoted ${nameOf(target.slot)} to the Active Spot.`, target.owner)
}

/**
 * Sends the whole Pokémon (every card in the stack, then every attachment) to its owner's discard
 * pile. During play the opponent is now owed Prize cards for it (1, 2 for an ex, 3 for a Mega
 * Evolution ex); in solo the single player is. Taking them and promoting are left to the players.
 */
export function knockOut(state: GameState, action: Of<'KNOCK_OUT'>): GameState {
  const target = findSlot(state, action.target)
  if (!target) return state
  const cards = [...target.slot.stack, ...target.slot.attached]
  const removed = updateSlot(state, target.slot.id, () => null)
  let next = withPlayer(removed, target.owner, { discard: [...removed.players[target.owner].discard, ...cards] })
  if (state.phase === 'playing') {
    const taker = state.mode === 'solo' ? 0 : opponentOf(target.owner)
    next = withPlayer(next, taker, { pendingPrizes: next.players[taker].pendingPrizes + prizeValue(topCard(target.slot).card) })
  }
  return appendLog(next, `${nameOf(target.slot)} was Knocked Out (${plural(cards.length, 'card')} discarded).`, target.owner)
}

/**
 * With automatic Knock Outs on, Knocks Out every Pokémon in play whose damage has reached its HP,
 * player 0's first. Pokémon without HP in the card data are left alone. Only during play.
 */
export function knockOutAtHp(state: GameState): GameState {
  if (!state.automation.knockOuts || state.phase !== 'playing') return state
  let next = state
  state.players.forEach((_, player) => {
    for (const slot of allPokemonInPlay(state, player)) {
      const hp = topCard(slot).card.hp
      if (hp !== undefined && hp > 0 && slot.damage >= hp) next = knockOut(next, { type: 'KNOCK_OUT', target: slot.id })
    }
  })
  return next
}

/** Adds damage in multiples of 10; a negative amount heals. Damage never goes below 0. A Pokémon whose damage reaches its HP is Knocked Out when automatic Knock Outs are on. */
export function addDamage(state: GameState, action: Of<'ADD_DAMAGE'>): GameState {
  const target = findSlot(state, action.target)
  if (!target || !Number.isInteger(action.amount) || action.amount === 0 || action.amount % 10 !== 0) return state
  const damage = Math.max(0, target.slot.damage + action.amount)
  if (damage === target.slot.damage) return state
  const next = updateSlot(state, target.slot.id, (slot) => ({ ...slot, damage }))
  const change = damage - target.slot.damage
  const name = nameOf(target.slot)
  const logged = appendLog(next, change > 0 ? `${name} took ${change} damage (${damage} total).` : `Healed ${-change} damage from ${name} (${damage} left).`, target.owner)
  return change > 0 ? knockOutAtHp(logged) : logged
}

export function setCondition(state: GameState, action: Of<'SET_CONDITION'>): GameState {
  const target = findSlot(state, action.target)
  if (!target || target.slot.condition === action.condition) return state
  const next = updateSlot(state, target.slot.id, (slot) => ({ ...slot, condition: action.condition, conditionSinceTurn: action.condition === null ? null : state.turn }))
  const label = (c: SpecialCondition) => `${c[0].toUpperCase()}${c.slice(1)}`
  const name = nameOf(target.slot)
  if (action.condition !== null) return appendLog(next, `${name} is now ${label(action.condition)}.`, target.owner)
  return appendLog(next, `${name} is no longer ${target.slot.condition ? label(target.slot.condition) : 'affected'}.`, target.owner)
}

function toggleMarker(state: GameState, ref: string, key: 'poisoned' | 'burned'): GameState {
  const target = findSlot(state, ref)
  if (!target) return state
  const next = updateSlot(state, target.slot.id, (slot) => ({ ...slot, [key]: !slot[key] }))
  const label = key === 'poisoned' ? 'Poisoned' : 'Burned'
  const name = nameOf(target.slot)
  return appendLog(next, target.slot[key] ? `${name} is no longer ${label}.` : `${name} is now ${label}.`, target.owner)
}

export const togglePoison = (state: GameState, action: Of<'TOGGLE_POISON'>) => toggleMarker(state, action.target, 'poisoned')
export const toggleBurn = (state: GameState, action: Of<'TOGGLE_BURN'>) => toggleMarker(state, action.target, 'burned')

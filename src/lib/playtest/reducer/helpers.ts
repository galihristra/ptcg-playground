// Small immutable building blocks shared by the reducer's handlers.

import { findSlot, isPileZone, locate, type CardLocation } from '../selectors'
import type { CardInstance, GameState, PlayerState, PokemonInPlay, TurnCounts, Zone } from '../types'

export const ZONE_LABEL: Record<Zone, string> = {
  deck: 'the deck',
  hand: 'the hand',
  prizes: 'the Prize cards',
  discard: 'the discard pile',
  lostZone: 'the Lost Zone',
  stadium: 'the Stadium spot',
  active: 'the Active Spot',
  bench: 'the Bench',
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** Adds a log line. In versus, `player` tags the line with the player it is about. */
export function appendLog(state: GameState, text: string, player?: number): GameState {
  const last = state.log[state.log.length - 1]
  const tag = state.mode === 'versus' && player !== undefined ? { player } : {}
  return { ...state, log: [...state.log, { n: (last?.n ?? 0) + 1, text, ...tag }] }
}

export function withPlayer(state: GameState, player: number, patch: Partial<PlayerState>): GameState {
  return { ...state, players: state.players.map((p, i) => (i === player ? { ...p, ...patch } : p)) }
}

export function withCounts(state: GameState, player: number, fn: (t: TurnCounts) => TurnCounts): GameState {
  return withPlayer(state, player, { turnCounts: fn(state.players[player].turnCounts) })
}

export const isPlayer = (state: GameState, player: unknown): player is number =>
  Number.isInteger(player) && (player as number) >= 0 && (player as number) < state.players.length

/** Applies `fn` to the Pokémon in play with this slot id, on whichever side it is. Returning null removes the slot. */
export function updateSlot(state: GameState, slotId: string, fn: (slot: PokemonInPlay) => PokemonInPlay | null): GameState {
  const found = findSlot(state, slotId)
  if (!found || found.slot.id !== slotId) return state
  const { active, bench } = state.players[found.owner]
  if (active?.id === slotId) return withPlayer(state, found.owner, { active: fn(active) })
  const next: PokemonInPlay[] = []
  for (const slot of bench) {
    const updated = slot.id === slotId ? fn(slot) : slot
    if (updated) next.push(updated)
  }
  return withPlayer(state, found.owner, { bench: next })
}

export type Taken = {
  state: GameState
  card: CardInstance
  from: CardLocation
  /** Side effects worth logging, e.g. attachments that were discarded. */
  notes: string[]
}

/**
 * Removes a card from wherever it is. Taking the last card of a Pokémon's stack removes the
 * Pokémon and sends its attachments to the discard pile, so nothing is orphaned. A card leaving
 * the Prize cards counts as a Prize taken.
 */
export function takeCard(state: GameState, uid: string): Taken | null {
  const from = locate(state, uid)
  if (!from) return null
  const { owner } = from
  const p = state.players[owner]
  const notes: string[] = []
  let next = state

  if (isPileZone(from.zone)) {
    next = withPlayer(state, owner, { [from.zone]: p[from.zone].filter((c) => c.uid !== uid) })
    if (from.zone === 'prizes') next = withPlayer(next, owner, { prizesTaken: p.prizesTaken + 1 })
  } else if (from.zone === 'stadium') {
    next = withPlayer(state, owner, { stadium: null })
  } else if (from.slotId) {
    let orphans: CardInstance[] = []
    next = updateSlot(state, from.slotId, (slot) => {
      if (from.where === 'attached') return { ...slot, attached: slot.attached.filter((c) => c.uid !== uid) }
      const stack = slot.stack.filter((c) => c.uid !== uid)
      if (stack.length > 0) return { ...slot, stack }
      orphans = slot.attached
      return null
    })
    if (orphans.length > 0) {
      next = withPlayer(next, owner, { discard: [...next.players[owner].discard, ...orphans] })
      notes.push(`${plural(orphans.length, 'attached card')} went to the discard pile`)
    }
  }
  return { state: next, card: from.card, from, notes }
}

export function newSlot(state: GameState, card: CardInstance): { state: GameState; slot: PokemonInPlay } {
  const slot: PokemonInPlay = {
    id: `p${state.nextSlot}`,
    stack: [card],
    attached: [],
    damage: 0,
    poisoned: false,
    burned: false,
    condition: null,
    conditionSinceTurn: null,
    enteredPlayOnTurn: state.turn,
    evolvedOnTurn: null,
    evolutionsOnTurn: 0,
  }
  return { state: { ...state, nextSlot: state.nextSlot + 1 }, slot }
}

/**
 * Puts a loose card into one of its owner's zones. `position` only matters for the deck (default
 * 'top'); other piles append. There is one Stadium spot on the table: a Stadium already in play,
 * on either side, goes to its owner's discard pile. The caller must check the Active Spot is empty.
 */
export function placeCard(
  state: GameState,
  owner: number,
  card: CardInstance,
  to: Zone,
  position: 'top' | 'bottom' = 'top',
): { state: GameState; notes: string[] } {
  const p = state.players[owner]
  if (to === 'deck') return { state: withPlayer(state, owner, { deck: position === 'bottom' ? [...p.deck, card] : [card, ...p.deck] }), notes: [] }
  if (isPileZone(to)) return { state: withPlayer(state, owner, { [to]: [...p[to], card] }), notes: [] }
  if (to === 'stadium') {
    let next = state
    const notes: string[] = []
    state.players.forEach((other, i) => {
      if (!other.stadium) return
      next = withPlayer(next, i, { stadium: null, discard: [...next.players[i].discard, other.stadium] })
      notes.push(`${other.stadium.card.name} was discarded`)
    })
    return { state: withPlayer(next, owner, { stadium: card }), notes }
  }
  const made = newSlot(state, card)
  if (to === 'active') return { state: withPlayer(made.state, owner, { active: made.slot }), notes: [] }
  return { state: withPlayer(made.state, owner, { bench: [...made.state.players[owner].bench, made.slot] }), notes: [] }
}

/** Moves up to `count` cards from the top of the player's deck to their hand. */
export function drawCards(state: GameState, player: number, count: number): { state: GameState; drawn: number } {
  const { deck, hand } = state.players[player]
  const drawn = Math.min(count, deck.length)
  if (drawn <= 0) return { state, drawn: 0 }
  return { state: withPlayer(state, player, { deck: deck.slice(drawn), hand: [...hand, ...deck.slice(0, drawn)] }), drawn }
}

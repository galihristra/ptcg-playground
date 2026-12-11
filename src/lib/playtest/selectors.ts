// Pure read helpers over GameState.

import { isBasicPokemon } from '../types'
import type { CardInstance, GameState, PlayerState, PokemonInPlay, Zone } from './types'

/** Zones that are plain ordered piles of cards. */
export const PILE_ZONES = ['deck', 'hand', 'prizes', 'discard', 'lostZone'] as const
export type PileZone = (typeof PILE_ZONES)[number]

export const ZONES: readonly Zone[] = [...PILE_ZONES, 'stadium', 'active', 'bench']

export const isPileZone = (zone: Zone): zone is PileZone => (PILE_ZONES as readonly Zone[]).includes(zone)

export type CardLocation = {
  /** Index of the player whose side the card is on. */
  owner: number
  zone: Zone
  /** 'zone' for a loose card; 'stack' or 'attached' for a card that is part of a Pokémon in play. */
  where: 'zone' | 'stack' | 'attached'
  /** Set when the card is part of a Pokémon in play. */
  slotId?: string
  card: CardInstance
}

const pokemonOf = (p: PlayerState): PokemonInPlay[] => (p.active ? [p.active, ...p.bench] : p.bench)

/** Active first, then the Bench in order. Without `player`, every player's Pokémon, player 0 first. */
export function allPokemonInPlay(state: GameState, player?: number): PokemonInPlay[] {
  if (player !== undefined) return state.players[player] ? pokemonOf(state.players[player]) : []
  return state.players.flatMap(pokemonOf)
}

/** Where a card currently is, or null for an unknown uid. */
export function locate(state: GameState, uid: string): CardLocation | null {
  for (let owner = 0; owner < state.players.length; owner++) {
    const p = state.players[owner]
    for (const zone of PILE_ZONES) {
      const card = p[zone].find((c) => c.uid === uid)
      if (card) return { owner, zone, where: 'zone', card }
    }
    if (p.stadium?.uid === uid) return { owner, zone: 'stadium', where: 'zone', card: p.stadium }
    for (const slot of pokemonOf(p)) {
      const zone: Zone = slot === p.active ? 'active' : 'bench'
      const inStack = slot.stack.find((c) => c.uid === uid)
      if (inStack) return { owner, zone, where: 'stack', slotId: slot.id, card: inStack }
      const attached = slot.attached.find((c) => c.uid === uid)
      if (attached) return { owner, zone, where: 'attached', slotId: slot.id, card: attached }
    }
  }
  return null
}

/** A Pokémon in play and its owner, from its slot id or from the uid of any card in its stack or attachments. */
export function findSlot(state: GameState, ref: string): { slot: PokemonInPlay; owner: number } | null {
  for (const byId of [true, false]) {
    for (let owner = 0; owner < state.players.length; owner++) {
      const slot = pokemonOf(state.players[owner]).find((s) =>
        byId ? s.id === ref : s.stack.some((c) => c.uid === ref) || s.attached.some((c) => c.uid === ref),
      )
      if (slot) return { slot, owner }
    }
  }
  return null
}

/** Resolves a Pokémon in play from its slot id or from the uid of any card in its stack or attachments. */
export function findInPlay(state: GameState, ref: string): PokemonInPlay | null {
  return findSlot(state, ref)?.slot ?? null
}

/** The visible card of a Pokémon in play. */
export function topCard(slot: PokemonInPlay): CardInstance {
  return slot.stack[slot.stack.length - 1]
}

export function hasBasicInHand(state: GameState, player = 0): boolean {
  return state.players[player]?.hand.some((c) => isBasicPokemon(c.card)) ?? false
}

/** The Stadium in play, whichever player played it. */
export function stadiumInPlay(state: GameState): { card: CardInstance; owner: number } | null {
  for (let owner = 0; owner < state.players.length; owner++) {
    const card = state.players[owner].stadium
    if (card) return { card, owner }
  }
  return null
}

export const opponentOf = (player: number): number => (player === 0 ? 1 : 0)

/**
 * Whose turn it is. Always 0 in solo. In versus, the player going first owns the odd turns; before
 * START_GAME it is player 0.
 */
export function currentPlayer(state: GameState): number {
  if (state.mode === 'solo' || state.turn === 0) return 0
  const first = state.players.findIndex((p) => p.goingFirst === true)
  if (first < 0) return 0
  return state.turn % 2 === 1 ? first : opponentOf(first)
}

/**
 * How many turns this player has started, counting the current one: 1 on their first turn. In solo
 * it is the game turn. 0 before the player's first turn.
 */
export function ownTurn(state: GameState, player: number): number {
  if (state.mode === 'solo') return state.turn
  const first = state.players[player]?.goingFirst
  if (state.turn === 0 || first == null) return 0
  return first ? Math.ceil(state.turn / 2) : Math.floor(state.turn / 2)
}

/** True when the player must choose a new Active Pokémon: the Active Spot is empty and a Benched Pokémon can fill it. */
export function needsPromotion(state: GameState, player: number): boolean {
  const p = state.players[player]
  return state.phase === 'playing' && p !== undefined && p.active === null && p.bench.length > 0
}

export type WinReason = 'prizes' | 'no-pokemon' | 'deck-out'

/**
 * How the game ended. `winner` is null for a draw (both players won at once) and, in solo, for a
 * deck-out, which the single player loses. `reasons` are the win conditions met: the winner's, or
 * in a draw both players'.
 */
export type GameResult = { winner: number | null; reasons: WinReason[] }

/** Whether this player's turn began with an empty deck: it is their turn, nothing was drawn, and there is nothing to draw. */
function deckedOut(state: GameState, player: number): boolean {
  const p = state.players[player]
  return currentPlayer(state) === player && p.deck.length === 0 && p.turnCounts.cardsDrawn === 0
}

/** Ways a player has won: all their Prize cards taken, the opponent has no Pokémon in play, or the opponent decked out. */
function winsFor(state: GameState, player: number): WinReason[] {
  const p = state.players[player]
  const out: WinReason[] = []
  if (p.prizes.length === 0 && p.prizesTaken > 0) out.push('prizes')
  if (state.mode === 'versus') {
    const other = opponentOf(player)
    if (allPokemonInPlay(state, other).length === 0) out.push('no-pokemon')
    if (deckedOut(state, other)) out.push('deck-out')
  }
  return out
}

/**
 * The result of the game, or null while it goes on. Derived, not stored, so moving cards back
 * clears it. Sudden Death is out of scope: a draw is just a draw.
 */
export function gameResult(state: GameState): GameResult | null {
  if (state.phase !== 'playing') return null
  if (state.mode === 'solo') {
    if (winsFor(state, 0).includes('prizes')) return { winner: 0, reasons: ['prizes'] }
    return deckedOut(state, 0) ? { winner: null, reasons: ['deck-out'] } : null
  }
  const wins = state.players.map((_, i) => winsFor(state, i))
  if (wins[0].length > 0 && wins[1].length > 0) return { winner: null, reasons: [...new Set([...wins[0], ...wins[1]])] }
  const winner = wins.findIndex((w) => w.length > 0)
  return winner < 0 ? null : { winner, reasons: wins[winner] }
}

/** Cards per pile, plus Pokémon in the Active Spot / on the Bench and 0 or 1 for the Stadium. */
export function zoneCounts(state: GameState, player = 0): Record<Zone, number> {
  const p = state.players[player]
  return {
    deck: p.deck.length,
    hand: p.hand.length,
    prizes: p.prizes.length,
    discard: p.discard.length,
    lostZone: p.lostZone.length,
    stadium: p.stadium ? 1 : 0,
    active: p.active ? 1 : 0,
    bench: p.bench.length,
  }
}

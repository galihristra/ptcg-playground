// Turns saved decks into a fresh game. Pure: the seed decides the shuffle.

import type { DeckEntry } from '../validation'
import { shuffle } from './rng'
import type { CardInstance, GameState, LogEntry, PlayerState, TurnCounts } from './types'

export const OPENING_HAND_SIZE = 7
export const PRIZE_COUNT = 6

/** uid prefix per player index. Player 0 has none, so solo games keep plain `${card.id}#${n}` uids. */
export const UID_PREFIX = ['', 'b:'] as const

/** The index of the player who owns a card, from its uid. */
export const ownerOfUid = (uid: string): number => (uid.startsWith(UID_PREFIX[1]) ? 1 : 0)

export const emptyTurnCounts = (): TurnCounts => ({ energyAttached: 0, supportersPlayed: 0, retreats: 0, stadiumsPlayed: 0, sameNameStadiums: 0, cardsDrawn: 0 })

export const emptyPlayer = (name = 'Player', deckEntries: DeckEntry[] = []): PlayerState => ({
  name,
  deckEntries,
  deck: [],
  hand: [],
  prizes: [],
  discard: [],
  lostZone: [],
  stadium: null,
  active: null,
  bench: [],
  goingFirst: null,
  turnCounts: emptyTurnCounts(),
  mulligans: 0,
  prizesTaken: 0,
  mulliganBonus: 0,
  pendingPrizes: 0,
})

/**
 * One CardInstance per physical copy, with uid `${prefix}${card.id}#${n}` (n from 1 per card id).
 * Entries are ordered by card id so the same deck and seed give the same game regardless of the
 * order the entries arrive in. Entries with a count below 1 are skipped.
 */
export function expandDeck(entries: DeckEntry[], prefix = ''): CardInstance[] {
  const sorted = entries.filter((e) => e.count >= 1).sort((a, b) => (a.card.id < b.card.id ? -1 : a.card.id > b.card.id ? 1 : 0))
  const seen = new Map<string, number>()
  const out: CardInstance[] = []
  for (const { card, count } of sorted) {
    for (let i = 0; i < Math.floor(count); i++) {
      const n = (seen.get(card.id) ?? 0) + 1
      seen.set(card.id, n)
      out.push({ uid: `${prefix}${card.id}#${n}`, card })
    }
  }
  return out
}

export interface PlayerDeck {
  name: string
  entries: DeckEntry[]
}

/** Shuffles each deck and draws its opening hand, player 0 first, threading one rng through both. */
function deal(decks: PlayerDeck[], seed: number, mode: GameState['mode']): GameState {
  let rng = seed >>> 0
  const players: PlayerState[] = []
  const log: LogEntry[] = []
  const initialUids: string[] = []
  decks.forEach((d, i) => {
    const all = expandDeck(d.entries, UID_PREFIX[i])
    const shuffled = shuffle(all, rng)
    rng = shuffled.seed
    const hand = shuffled.cards.slice(0, OPENING_HAND_SIZE)
    players.push({ ...emptyPlayer(d.name, d.entries), deck: shuffled.cards.slice(OPENING_HAND_SIZE), hand })
    initialUids.push(...all.map((c) => c.uid))
    const text =
      hand.length < OPENING_HAND_SIZE
        ? `Shuffled the deck. It has only ${all.length} card${all.length === 1 ? '' : 's'}, so drew ${hand.length} for the opening hand.`
        : `Shuffled the deck (${all.length} cards) and drew ${OPENING_HAND_SIZE}.`
    log.push({ n: log.length + 1, text, ...(mode === 'versus' ? { player: i } : {}) })
  })
  return { mode, phase: 'setup', players, turn: 0, nextSlot: 1, rng, initialUids, log }
}

/** A shuffled deck with the opening hand drawn, in the `setup` phase. Any deck size is allowed. */
export function createGame(entries: DeckEntry[], seed: number, name = 'Player'): GameState {
  return deal([{ name, entries }], seed, 'solo')
}

/** Two decks for hot-seat play, each shuffled with its opening hand drawn, in the `setup` phase. */
export function createVersusGame(decks: [PlayerDeck, PlayerDeck], seed: number): GameState {
  return deal(decks, seed, 'versus')
}

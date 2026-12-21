// Turns saved decks into a fresh game. Pure: the seed decides the shuffle.

import type { DeckEntry } from '../validation'
import { shuffle } from './rng'
import type { Automation, CardInstance, GameState, LogEntry, PlayerState, TurnCounts } from './types'

export const OPENING_HAND_SIZE = 7
export const PRIZE_COUNT = 6

/** uid prefix per player index. Player 0 has none, so solo games keep plain `${card.id}#${n}` uids. */
export const UID_PREFIX = ['', 'b:'] as const

/** The index of the player who owns a card, from its uid. */
export const ownerOfUid = (uid: string): number => (uid.startsWith(UID_PREFIX[1]) ? 1 : 0)

export const emptyTurnCounts = (): TurnCounts => ({ energyAttached: 0, supportersPlayed: 0, retreats: 0, stadiumsPlayed: 0, sameNameStadiums: 0, cardsDrawn: 0, attackBonuses: [] })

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

/**
 * The engine's default when no automation is passed: everything by hand except Knock Outs at HP,
 * which attacks always did. Tests rely on it, so a game only draws or checks up when asked to.
 */
export const MANUAL_AUTOMATION: Automation = { turnDraw: false, checkup: false, knockOuts: true, confusion: false }

/** What a new game in the app starts with. Checkup is off in solo, where the opponent is imaginary. */
export function defaultAutomation(mode: GameState['mode']): Automation {
  return { turnDraw: true, checkup: mode === 'versus', knockOuts: true, confusion: true }
}

export interface PlayerDeck {
  name: string
  entries: DeckEntry[]
}

/** Shuffles each deck and draws its opening hand, player 0 first, threading one rng through both. */
function deal(decks: PlayerDeck[], seed: number, mode: GameState['mode'], automation: Automation): GameState {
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
  return { mode, phase: 'setup', players, turn: 0, nextSlot: 1, rng, initialUids, automation: { ...automation }, log }
}

/** A shuffled deck with the opening hand drawn, in the `setup` phase. Any deck size is allowed. */
export function createGame(entries: DeckEntry[], seed: number, name = 'Player', automation: Automation = MANUAL_AUTOMATION): GameState {
  return deal([{ name, entries }], seed, 'solo', automation)
}

/** Two decks for hot-seat play, each shuffled with its opening hand drawn, in the `setup` phase. */
export function createVersusGame(decks: [PlayerDeck, PlayerDeck], seed: number, automation: Automation = MANUAL_AUTOMATION): GameState {
  return deal(decks, seed, 'versus', automation)
}

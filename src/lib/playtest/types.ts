// Playtest engine state model. Everything here is plain serializable data (no Maps, Sets, classes
// or functions) so a game can be snapshotted for undo, dumped to JSON and compared in tests.
// Scope is the current Standard format only: no VSTAR/GX markers or other legacy mechanics.
//
// Card ownership: player 0's uids are `${card.id}#${n}`, player 1's carry a `b:` prefix. Cards never
// change sides, so an action that names a card (or a Pokémon in play) acts on that card's owner.

import type { Card } from '../types'
import type { DeckEntry } from '../validation'

export type Zone = 'deck' | 'hand' | 'prizes' | 'discard' | 'lostZone' | 'stadium' | 'active' | 'bench'

/** One physical copy of a card. */
export type CardInstance = {
  /** Unique per copy: `${card.id}#${n}`, n from 1. */
  uid: string
  card: Card
}

export type SpecialCondition = 'asleep' | 'confused' | 'paralyzed'

export type PokemonInPlay = {
  /** Stable slot id ('p1', 'p2', ...). It survives evolving and devolving, so use it for React keys. */
  id: string
  /** Bottom to top, e.g. [Basic, Stage 1, Stage 2]. The last element is the visible card. */
  stack: CardInstance[]
  /** Energy and Tools. */
  attached: CardInstance[]
  /** Total damage on the Pokémon, in multiples of 10. */
  damage: number
  poisoned: boolean
  burned: boolean
  /** Asleep, Confused and Paralyzed are mutually exclusive. */
  condition: SpecialCondition | null
  /** Turn the current `condition` was set on, or null without one. Pokémon Checkup uses it to know when Paralysis ends. */
  conditionSinceTurn: number | null
  enteredPlayOnTurn: number
  /** Turn of the most recent evolution, or null if it has not evolved since entering play. */
  evolvedOnTurn: number | null
  /** How many times it evolved during `evolvedOnTurn` (0 if it never evolved). */
  evolutionsOnTurn: number
}

/** Extra damage for attacks this turn from a card effect (Black Belt's Training). Applied before Weakness and Resistance. */
export type AttackBonus = {
  amount: number
  /** The defending Active Pokémon it applies to. */
  against: 'any' | 'ex' | 'exOrV'
  /** Only attacks by Pokémon without a Rule Box. */
  attackerNoRuleBox?: boolean
  /** The card that gave it, for the attack dialog. */
  source: string
}

/** Per-turn counters, reset by END_TURN. Counters (not booleans) so a second play in a turn is visible to warnings. */
export type TurnCounts = {
  energyAttached: number
  supportersPlayed: number
  retreats: number
  stadiumsPlayed: number
  /** Stadiums played onto a Stadium with the same name, which the rules do not allow. */
  sameNameStadiums: number
  /** Cards drawn with DRAW this turn. 0 at the start of a turn, so it also tells whether the turn's draw happened. */
  cardsDrawn: number
  /** Damage bonuses for attacks this turn. */
  attackBonuses: AttackBonus[]
}

export type LogEntry = {
  /** 1-based sequence number. */
  n: number
  text: string
  /** Index of the player the entry is about. Only set in a versus game. */
  player?: number
}

export type PlayerState = {
  /** Shown in versus games, e.g. the deck name. */
  name: string
  /** The deck this player's cards came from, so RESET stays pure. */
  deckEntries: DeckEntry[]
  /** Index 0 is the top of the deck. */
  deck: CardInstance[]
  hand: CardInstance[]
  prizes: CardInstance[]
  discard: CardInstance[]
  lostZone: CardInstance[]
  /**
   * The Stadium this player put into play. There is only one Stadium spot on the table, so at most
   * one player has one; it is kept on its owner's side so it goes to the owner's discard pile.
   */
  stadium: CardInstance | null
  active: PokemonInPlay | null
  bench: PokemonInPlay[]
  /** null until START_GAME. */
  goingFirst: boolean | null
  turnCounts: TurnCounts
  mulligans: number
  /** Prize cards that have left the prize zone. Expected prizes remaining = 6 - prizesTaken. */
  prizesTaken: number
  /** Versus: extra cards this player may still draw because the opponent took mulligans. Set by START_GAME. */
  mulliganBonus: number
  /** Prize cards this player is owed for Knocking Out a Pokémon and has not taken yet. In solo the Knock Outs are of dummy targets, so the single player is owed them. */
  pendingPrizes: number
}

/**
 * What the engine does by itself. Each step is logged and can be undone, and every one can still be
 * done by hand with the generic actions.
 */
export type Automation = {
  /** Draw a card for the player whose turn starts (also turn 1, as in current rules). */
  turnDraw: boolean
  /** Run Pokémon Checkup between turns: Poison, Burn, Asleep and Paralysis. */
  checkup: boolean
  /** Knock Out any Pokémon whose damage reaches its HP, after an attack, a damage change or Checkup. */
  knockOuts: boolean
  /** Flip the coin for a Confused attacker: on tails the attack fails and it takes 30 damage. */
  confusion: boolean
}

export type AutomationKey = keyof Automation

/**
 * 'solo' plays one deck alone (goldfishing). 'versus' is hot-seat: one person plays both decks,
 * player 0 and player 1, taking turns.
 */
export type GameMode = 'solo' | 'versus'

export type GameState = {
  mode: GameMode
  phase: 'setup' | 'playing'
  /** One player in solo, two in versus. Every card stays on its owner's side. */
  players: PlayerState[]
  /**
   * 0 during setup, 1+ once playing. Counts every turn of the game: in versus, turn 1 belongs to the
   * player going first, turn 2 to the other player, and so on.
   */
  turn: number
  /** Number for the next PokemonInPlay slot id. Shared by both players so slot ids stay unique. */
  nextSlot: number
  /** PRNG state (unsigned 32-bit). Every shuffle and coin flip consumes and updates it. */
  rng: number
  /** Every uid in the game, for the conservation invariant. */
  initialUids: string[]
  automation: Automation
  log: LogEntry[]
}

/**
 * Card references are by uid; the reducer finds the card itself. `target` and `benchTarget` accept
 * either a slot id or the uid of any card in that Pokémon's stack or attachments.
 */
export type Action =
  // setup. `player` defaults to player 0.
  | { type: 'MULLIGAN'; player?: number }
  | { type: 'PLACE_OPENING'; active: string; bench: string[] }
  /** `goingFirst` is for player 0; in versus the other player goes second, and the other way round. */
  | { type: 'START_GAME'; goingFirst: boolean }
  // generic movement. `player` defaults to the player whose turn it is.
  | { type: 'DRAW'; count: number; player?: number }
  | { type: 'MOVE'; uid: string; to: Zone; position?: 'top' | 'bottom' }
  | { type: 'SHUFFLE_DECK'; player?: number }
  | { type: 'PUT_ON_BOTTOM'; uids: string[] }
  /** Takes one Prize card. Lowers `pendingPrizes` while it is above 0. */
  | { type: 'TAKE_PRIZE'; uid: string }
  /** Takes every Prize card the player is owed after a Knock Out, from the top of their Prize cards. */
  | { type: 'TAKE_PENDING_PRIZES'; player: number }
  /** Forgets the Prize cards the player is owed, e.g. after a mistaken Knock Out. */
  | { type: 'SKIP_PENDING_PRIZES'; player: number }
  /** Draws `count` of the extra cards from the opponent's mulligans (0 skips the rest). Never more than `mulliganBonus`. */
  | { type: 'DRAW_MULLIGAN_BONUS'; player: number; count: number }
  // playing cards
  | { type: 'PLAY_TO_BENCH'; uid: string }
  | { type: 'EVOLVE'; uid: string; target: string }
  | { type: 'ATTACH'; uid: string; target: string }
  | { type: 'PLAY_TRAINER'; uid: string }
  | { type: 'RETREAT'; benchTarget: string }
  | { type: 'PROMOTE'; benchTarget: string }
  /** Swaps a Benched Pokémon into the Active Spot because of a card effect (Switch, Boss's Orders). Unlike RETREAT it is not counted. */
  | { type: 'SWITCH'; benchTarget: string }
  | { type: 'KNOCK_OUT'; target: string }
  // markers
  | { type: 'ADD_DAMAGE'; target: string; amount: number }
  | { type: 'SET_CONDITION'; target: string; condition: SpecialCondition | null }
  | { type: 'TOGGLE_POISON'; target: string }
  | { type: 'TOGGLE_BURN'; target: string }
  /**
   * The Active Pokémon of the player whose turn it is uses its attack number `index` (0-based, in
   * card order), then the turn ends. In versus, `damage` (a multiple of 10, Weakness and Resistance
   * already applied) is put on the opponent's Active Pokémon, which is Knocked Out if that reaches
   * its HP. In solo the damage is only logged. The attack's text is left to the players.
   */
  | { type: 'ATTACK'; index: number; damage?: number }
  /** Moves the player's whole hand to their discard pile. */
  | { type: 'DISCARD_HAND'; player: number }
  /** Moves the player's whole hand into their deck: shuffled in, or on the bottom in random order (Iono). */
  | { type: 'HAND_TO_DECK'; player: number; position: 'shuffle' | 'bottom' }
  /**
   * Several actions applied in order as one step, so a card effect is one undo. Actions that do
   * nothing are skipped.
   */
  | { type: 'BATCH'; actions: Action[] }
  /** Writes a line to the log, e.g. a card effect's reminder of a condition the game can't check. */
  | { type: 'NOTE'; text: string; player?: number }
  /** Attacks by this player's Pokémon do more damage this turn (card effects). */
  | { type: 'ADD_ATTACK_BONUS'; player: number; bonus: AttackBonus }
  // turn / misc
  /** Runs Pokémon Checkup now, for when automatic Checkup is off. */
  | { type: 'POKEMON_CHECKUP' }
  | { type: 'SET_AUTOMATION'; key: AutomationKey; value: boolean }
  | { type: 'FLIP_COIN' }
  | { type: 'END_TURN' }
  | { type: 'RESET'; seed?: number }

export type ActionType = Action['type']

export type WarningCode =
  | 'bench-over-5'
  | 'no-basic-in-setup-hand'
  | 'multiple-supporters'
  | 'multiple-energy-attachments'
  | 'multiple-retreats'
  | 'multiple-stadiums'
  | 'supporter-first-turn'
  | 'evolve-mismatch'
  | 'evolve-same-turn'
  | 'prize-count'
  | 'duplicate-stadium-name'
  | 'non-pokemon-in-play'
  | 'prizes-not-taken'

/** A soft rule violation. Warnings are derived from state and never block an action. */
export type Warning = {
  /** The player the warning is about. */
  player: number
  code: WarningCode
  message: string
  relatedUids?: string[]
}

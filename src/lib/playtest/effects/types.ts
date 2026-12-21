// Card effects as data. An effect is a list of steps; each step turns into ordinary reducer actions,
// some after a choice by the player. See run.ts for how a step is resolved.

import type { Category } from '../../types'
import type { AttackBonus } from '../types'

/** Which cards a search, a cost or a choice may take. Every field given must match. */
export type CardFilter = {
  category?: Category
  /** 'Item', 'Supporter', 'Stadium' or 'Tool'. */
  trainerType?: string
  /** Basic Pokémon only. */
  basicPokemon?: boolean
  /** Stage 1 or Stage 2 Pokémon. */
  evolution?: boolean
  /** A Pokémon of this TCGdex stage: 'Basic', 'Stage1' or 'Stage2'. */
  stage?: string
  /** Pokémon of this type, e.g. 'Darkness'. */
  pokemonType?: string
  pokemonEx?: boolean
  megaEx?: boolean
  /** Pokémon without a Rule Box (not ex, V, Radiant...). */
  noRuleBox?: boolean
  basicEnergy?: boolean
  /** A basic Energy of this type, e.g. 'Fire'. */
  energyType?: string
  /** Pokémon with at most this much HP. */
  maxHp?: number
  /** Names starting with this, e.g. "Team Rocket's". */
  namePrefix?: string
  /** Matches when any of these filters does (e.g. a Pokémon or a basic Energy). */
  anyOf?: CardFilter[]
}

/** The player an effect step is about, from the side of the card's owner. */
export type Who = 'self' | 'opponent' | 'each'

/** A condition on the card's use. Unmet conditions are shown as a warning; they never block. */
export type Check =
  | { kind: 'opponentPrizesAtMost'; count: number }
  | { kind: 'lastCardInHand' }
  /** Something the game doesn't track: always shown as a reminder. */
  | { kind: 'reminder'; text: string }

export type EffectStep =
  /**
   * Draws cards. 'prizes' draws as many as that player has Prize cards left (Iono). `ifSixPrizes`
   * replaces the count when the player has exactly 6 Prize cards left (Lillie's Determination).
   */
  | { kind: 'draw'; count: number | 'prizes'; who?: Who; ifSixPrizes?: number }
  /** Draws until the hand has `size` cards; `bigger` when every Pokémon in play matches its filter. */
  | { kind: 'drawUntil'; size: number; bigger?: { size: number; allInPlay: CardFilter } }
  | { kind: 'discardHand'; who?: Who }
  /** The hand goes into the deck: shuffled in, or on the bottom in random order. */
  | { kind: 'handToDeck'; who?: Who; position: 'shuffle' | 'bottom' }
  /**
   * Discard cards from a hand: exactly `count` (a cost), up to `count` when `upTo`, or down to
   * `downTo` cards left. `drawPer` draws that many cards for each card discarded (Gwynn).
   */
  | { kind: 'discardFromHand'; count?: number; upTo?: boolean; downTo?: number; who?: 'self' | 'opponent'; filter?: CardFilter; drawPer?: number }
  /**
   * Choose cards from the deck or discard pile. `to`: the hand, the Bench, the top of the deck in
   * the order picked (after shuffling), or 'held' to attach them in the next `attachHeld` step.
   * A deck search shuffles afterwards unless `shuffle` is false (another search follows). `min`
   * makes the cards required when the pile has them. `differentNames` excludes cards with the
   * same name as a card already picked during this effect (Energy of different types).
   */
  | {
      kind: 'search'
      from: 'deck' | 'discard'
      filter: CardFilter
      max: number
      min?: number
      to: 'hand' | 'bench' | 'top' | 'held'
      shuffle?: boolean
      differentNames?: boolean
      label: string
    }
  /** Attaches the cards held by the last search to one of the owner's Pokémon they choose. */
  | { kind: 'attachHeld' }
  /**
   * For each of up to `max` of the owner's Pokémon matching `pokemon`, attach a card matching
   * `card` from the deck, then shuffle. `poisonActive` Poisons the Active Pokémon if it got one.
   */
  | { kind: 'attachFromDeck'; pokemon: CardFilter; card: CardFilter; max: number; poisonActive?: boolean; label: string }
  /**
   * Heals damage from the Active Pokémon, or from one of the owner's Pokémon matching `filter`.
   * `energyToHand` then returns all its Energy to the hand, if any damage was healed.
   */
  | { kind: 'heal'; amount: number | 'all'; target: 'active' | 'choose'; filter?: CardFilter; energyToHand?: boolean }
  /** The owner switches their Active Pokémon with one of their Benched Pokémon; both must match `filter`. */
  | { kind: 'switchSelf'; filter?: CardFilter }
  /** Switches in one of the opponent's Benched Pokémon. With `ifPrevious`, only if the step before did something. */
  | { kind: 'gust'; ifPrevious?: boolean }
  /** Attacks this turn do more damage. The attack dialog adds it. */
  | { kind: 'attackBonus'; bonus: Omit<AttackBonus, 'source'> }
  /** The player chooses one of the options; its steps run next. */
  | { kind: 'choice'; options: { label: string; steps: EffectStep[] }[] }
  | { kind: 'check'; check: Check }

export type CardEffect = {
  /** What the effect does, in a sentence, for the confirm dialog. */
  summary: string
  steps: EffectStep[]
  /** 'list' for a hand-written effect, 'text' for one read from the card text. */
  source: 'list' | 'text'
}

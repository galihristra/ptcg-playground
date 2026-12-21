// Card effects as data. An effect is a list of steps; each step turns into ordinary reducer actions,
// some after a choice by the player. See run.ts for how a step is resolved.

import type { Category } from '../../types'

/** Which cards a search or a cost may take. Every field given must match. */
export type CardFilter = {
  category?: Category
  /** 'Item', 'Supporter', 'Stadium' or 'Tool'. */
  trainerType?: string
  /** Basic Pokémon only. */
  basicPokemon?: boolean
  basicEnergy?: boolean
  /** Pokémon with at most this much HP. */
  maxHp?: number
  /** Matches when any of these filters does (e.g. a Pokémon or a basic Energy). */
  anyOf?: CardFilter[]
}

/** The player an effect step is about, from the side of the card's owner. */
export type Who = 'self' | 'opponent' | 'each'

export type EffectStep =
  /** Draws cards. 'prizes' draws as many as that player has Prize cards left (Iono). */
  | { kind: 'draw'; count: number | 'prizes'; who?: Who }
  | { kind: 'discardHand'; who?: Who }
  /** The hand goes into the deck: shuffled in, or on the bottom in random order. */
  | { kind: 'handToDeck'; who?: Who; position: 'shuffle' | 'bottom' }
  /** A cost: discard exactly `count` other cards from the hand (fewer only if the hand has fewer). */
  | { kind: 'discardFromHand'; count: number; filter?: CardFilter }
  /**
   * Choose cards from the deck or discard pile and put them in the hand or onto the Bench. A search
   * of the deck shuffles it afterwards unless `shuffle` is false (when another search follows).
   */
  | { kind: 'search'; from: 'deck' | 'discard'; filter: CardFilter; max: number; to: 'hand' | 'bench'; shuffle?: boolean; label: string }
  /** Heals damage from the Active Pokémon, or from one of the owner's Pokémon they choose. */
  | { kind: 'heal'; amount: number; target: 'active' | 'choose' }
  /** The owner switches their Active Pokémon with one of their Benched Pokémon. */
  | { kind: 'switchSelf' }
  /** The owner switches in one of the opponent's Benched Pokémon to the opponent's Active Spot. */
  | { kind: 'gust' }

export type CardEffect = {
  /** What the effect does, in a sentence, for the confirm dialog. */
  summary: string
  steps: EffectStep[]
  /** 'list' for a hand-written effect, 'text' for one read from the card text. */
  source: 'list' | 'text'
}

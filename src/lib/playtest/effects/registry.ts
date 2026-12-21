// Hand-written effects for staple cards, by name. These win over effects read from the card text.
// Keep each entry to what the card says; anything a step can't express stays manual.

import type { CardEffect, CardFilter, EffectStep } from './types'

const BASIC_POKEMON: CardFilter = { basicPokemon: true }
const POKEMON: CardFilter = { category: 'Pokemon' }
const BASIC_ENERGY: CardFilter = { basicEnergy: true }

const list = (summary: string, ...steps: EffectStep[]): Omit<CardEffect, 'source'> => ({ summary, steps })

/** Keyed by normalizeName() of the card name. */
export const EFFECT_LIST: Record<string, Omit<CardEffect, 'source'>> = {
  "professor's research": list('Discard your hand and draw 7 cards.', { kind: 'discardHand' }, { kind: 'draw', count: 7 }),
  carmine: list('Discard your hand and draw 5 cards.', { kind: 'discardHand' }, { kind: 'draw', count: 5 }),
  iono: list(
    'Each player puts their hand on the bottom of their deck in random order, then draws a card for each of their remaining Prize cards.',
    { kind: 'handToDeck', who: 'each', position: 'bottom' },
    { kind: 'draw', count: 'prizes', who: 'each' },
  ),
  judge: list('Each player shuffles their hand into their deck and draws 4 cards.', { kind: 'handToDeck', who: 'each', position: 'shuffle' }, { kind: 'draw', count: 4, who: 'each' }),
  "boss's orders": list("Switch in 1 of your opponent's Benched Pokémon to the Active Spot.", { kind: 'gust' }),
  switch: list('Switch your Active Pokémon with 1 of your Benched Pokémon.', { kind: 'switchSelf' }),
  'prime catcher': list(
    "Switch in 1 of your opponent's Benched Pokémon to the Active Spot. If you do, switch your Active Pokémon with 1 of your Benched Pokémon.",
    { kind: 'gust' },
    { kind: 'switchSelf' },
  ),
  'nest ball': list('Search your deck for a Basic Pokémon and put it onto your Bench.', { kind: 'search', from: 'deck', filter: BASIC_POKEMON, max: 1, to: 'bench', label: 'a Basic Pokémon' }),
  'buddy-buddy poffin': list('Search your deck for up to 2 Basic Pokémon with 70 HP or less and put them onto your Bench.', {
    kind: 'search',
    from: 'deck',
    filter: { basicPokemon: true, maxHp: 70 },
    max: 2,
    to: 'bench',
    label: 'up to 2 Basic Pokémon with 70 HP or less',
  }),
  'ultra ball': list(
    'Discard 2 other cards from your hand, then search your deck for a Pokémon and put it into your hand.',
    { kind: 'discardFromHand', count: 2 },
    { kind: 'search', from: 'deck', filter: POKEMON, max: 1, to: 'hand', label: 'a Pokémon' },
  ),
  'earthen vessel': list(
    'Discard 1 other card from your hand, then search your deck for up to 2 Basic Energy cards and put them into your hand.',
    { kind: 'discardFromHand', count: 1 },
    { kind: 'search', from: 'deck', filter: BASIC_ENERGY, max: 2, to: 'hand', label: 'up to 2 Basic Energy cards' },
  ),
  arven: list(
    'Search your deck for an Item card and a Pokémon Tool card and put them into your hand.',
    { kind: 'search', from: 'deck', filter: { category: 'Trainer', trainerType: 'Item' }, max: 1, to: 'hand', shuffle: false, label: 'an Item card' },
    { kind: 'search', from: 'deck', filter: { category: 'Trainer', trainerType: 'Tool' }, max: 1, to: 'hand', label: 'a Pokémon Tool card' },
  ),
  'energy retrieval': list('Put up to 2 Basic Energy cards from your discard pile into your hand.', {
    kind: 'search',
    from: 'discard',
    filter: BASIC_ENERGY,
    max: 2,
    to: 'hand',
    label: 'up to 2 Basic Energy cards',
  }),
  'night stretcher': list('Put a Pokémon or a Basic Energy card from your discard pile into your hand.', {
    kind: 'search',
    from: 'discard',
    filter: { anyOf: [POKEMON, BASIC_ENERGY] },
    max: 1,
    to: 'hand',
    label: 'a Pokémon or a Basic Energy card',
  }),
  potion: list('Heal 30 damage from 1 of your Pokémon.', { kind: 'heal', amount: 30, target: 'choose' }),
}

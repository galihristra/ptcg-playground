// Hand-written effects for staple cards, by name. These win over effects read from the card text.
// Keep each entry to what the card says; anything a step can't express stays manual.

import type { CardEffect, CardFilter, EffectStep } from './types'

const BASIC_POKEMON: CardFilter = { basicPokemon: true }
const POKEMON: CardFilter = { category: 'Pokemon' }
const BASIC_ENERGY: CardFilter = { basicEnergy: true }

const list = (summary: string, ...steps: EffectStep[]): Omit<CardEffect, 'source'> => ({ summary, steps })

const TEAM_ROCKET: CardFilter = { category: 'Pokemon', namePrefix: "Team Rocket's" }
const NO_RULE_BOX_POKEMON: CardFilter = { category: 'Pokemon', noRuleBox: true }

/**
 * Keyed by normalizeName() of the card name. Supporters first, from Galih's list (Dec 2026),
 * written from each card's printed text. Cards whose effect lasts (Acerola's Mischief) stay manual.
 */
export const EFFECT_LIST: Record<string, Omit<CardEffect, 'source'>> = {
  cyrano: list('Search your deck for up to 3 Pokémon ex and put them into your hand.', {
    kind: 'search',
    from: 'deck',
    filter: { pokemonEx: true },
    max: 3,
    to: 'hand',
    label: 'up to 3 Pokémon ex',
  }),
  crispin: list(
    'Search your deck for up to 2 Basic Energy cards of different types. Put 1 into your hand and attach the other to 1 of your Pokémon.',
    { kind: 'search', from: 'deck', filter: BASIC_ENERGY, max: 1, to: 'hand', shuffle: false, label: 'a Basic Energy card to put into your hand' },
    { kind: 'search', from: 'deck', filter: BASIC_ENERGY, max: 1, to: 'held', differentNames: true, label: 'a Basic Energy card of a different type' },
    { kind: 'attachHeld' },
  ),
  "ciphermaniac's codebreaking": list('Search your deck for 2 cards, shuffle your deck, then put those cards on top of it in any order.', {
    kind: 'search',
    from: 'deck',
    filter: {},
    min: 2,
    max: 2,
    to: 'top',
    label: '2 cards',
  }),
  "lillie's determination": list(
    'Shuffle your hand into your deck, then draw 6 cards, or 8 if you have exactly 6 Prize cards left.',
    { kind: 'handToDeck', position: 'shuffle' },
    { kind: 'draw', count: 6, ifSixPrizes: 8 },
  ),
  dawn: list(
    'Search your deck for a Basic Pokémon, a Stage 1 Pokémon and a Stage 2 Pokémon and put them into your hand.',
    { kind: 'search', from: 'deck', filter: BASIC_POKEMON, max: 1, to: 'hand', shuffle: false, label: 'a Basic Pokémon' },
    { kind: 'search', from: 'deck', filter: { stage: 'Stage1' }, max: 1, to: 'hand', shuffle: false, label: 'a Stage 1 Pokémon' },
    { kind: 'search', from: 'deck', filter: { stage: 'Stage2' }, max: 1, to: 'hand', label: 'a Stage 2 Pokémon' },
  ),
  "wally's compassion": list('Heal all damage from 1 of your Mega Evolution Pokémon ex. If you do, put all Energy attached to it into your hand.', {
    kind: 'heal',
    amount: 'all',
    target: 'choose',
    filter: { megaEx: true },
    energyToHand: true,
  }),
  hilda: list(
    'Search your deck for an Evolution Pokémon and an Energy card and put them into your hand.',
    { kind: 'search', from: 'deck', filter: { evolution: true }, max: 1, to: 'hand', shuffle: false, label: 'an Evolution Pokémon' },
    { kind: 'search', from: 'deck', filter: { category: 'Energy' }, max: 1, to: 'hand', label: 'an Energy card' },
  ),
  "janine's secret art": list(
    'For each of up to 2 of your Darkness Pokémon, attach a Basic Darkness Energy from your deck. If your Active Pokémon got one, it is now Poisoned.',
    { kind: 'attachFromDeck', pokemon: { pokemonType: 'Darkness' }, card: { energyType: 'Darkness' }, max: 2, poisonActive: true, label: 'Darkness Pokémon' },
  ),
  "black belt's training": list("Attacks this turn do 40 more damage to your opponent's Active Pokémon ex.", { kind: 'attackBonus', bonus: { amount: 40, against: 'ex' } }),
  "lana's aid": list('Put up to 3 Pokémon without a Rule Box and Basic Energy cards, in any combination, from your discard pile into your hand.', {
    kind: 'search',
    from: 'discard',
    filter: { anyOf: [NO_RULE_BOX_POKEMON, BASIC_ENERGY] },
    max: 3,
    to: 'hand',
    label: 'up to 3 Pokémon without a Rule Box or Basic Energy cards',
  }),
  firebreather: list('Search your deck for up to 7 Basic Fire Energy cards and put them into your hand.', {
    kind: 'search',
    from: 'deck',
    filter: { energyType: 'Fire' },
    max: 7,
    to: 'hand',
    label: 'up to 7 Basic Fire Energy cards',
  }),
  gwynn: list('Discard up to 2 Pokémon without a Rule Box from your hand, and draw 3 cards for each one discarded.', {
    kind: 'discardFromHand',
    count: 2,
    upTo: true,
    filter: NO_RULE_BOX_POKEMON,
    drawPer: 3,
  }),
  "gladion's final battle": list(
    "Attacks this turn by your Pokémon without a Rule Box do 80 more damage to your opponent's Active Pokémon. Only when it is the last card in your hand.",
    { kind: 'check', check: { kind: 'lastCardInHand' } },
    { kind: 'attackBonus', bonus: { amount: 80, against: 'any', attackerNoRuleBox: true } },
  ),
  kieran: list('Choose 1: switch your Active Pokémon with a Benched one, or attacks this turn do 30 more damage to Active Pokémon ex and V.', {
    kind: 'choice',
    options: [
      { label: 'Switch your Active Pokémon with 1 of your Benched Pokémon.', steps: [{ kind: 'switchSelf' }] },
      { label: "Attacks this turn do 30 more damage to your opponent's Active Pokémon ex and V.", steps: [{ kind: 'attackBonus', bonus: { amount: 30, against: 'exOrV' } }] },
    ],
  }),
  "xerosic's machinations": list('Your opponent discards cards from their hand until they have 3.', { kind: 'discardFromHand', who: 'opponent', downTo: 3 }),
  "team rocket's petrel": list('Search your deck for a Trainer card and put it into your hand.', {
    kind: 'search',
    from: 'deck',
    filter: { category: 'Trainer' },
    max: 1,
    to: 'hand',
    label: 'a Trainer card',
  }),
  "team rocket's giovanni": list(
    "Switch your Active Team Rocket's Pokémon with 1 of your Benched Team Rocket's Pokémon. If you do, switch in 1 of your opponent's Benched Pokémon.",
    { kind: 'switchSelf', filter: TEAM_ROCKET },
    { kind: 'gust', ifPrevious: true },
  ),
  "team rocket's proton": list("Search your deck for up to 3 Basic Team Rocket's Pokémon and put them into your hand.", {
    kind: 'search',
    from: 'deck',
    filter: { basicPokemon: true, namePrefix: "Team Rocket's" },
    max: 3,
    to: 'hand',
    label: "up to 3 Basic Team Rocket's Pokémon",
  }),
  "team rocket's ariana": list("Draw until you have 5 cards in your hand, or 8 if all your Pokémon in play are Team Rocket's Pokémon.", {
    kind: 'drawUntil',
    size: 5,
    bigger: { size: 8, allInPlay: TEAM_ROCKET },
  }),
  "team rocket's archer": list(
    'Each player shuffles their hand into their deck. Then you draw 5 cards and your opponent draws 3.',
    { kind: 'check', check: { kind: 'reminder', text: "only usable if any of your Team Rocket's Pokémon were Knocked Out during your opponent's last turn." } },
    { kind: 'handToDeck', who: 'each', position: 'shuffle' },
    { kind: 'draw', count: 5 },
    { kind: 'draw', count: 3, who: 'opponent' },
  ),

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
